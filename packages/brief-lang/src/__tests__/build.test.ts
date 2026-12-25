import { describe, expect, it } from "vitest";
import { build, compile, createStore, merge, parse, type Call, type Update } from "../index";

const APP = `app Hall
data Show
  title*
  date: date
data Booking
  show -> Show
  guest*
  seat: number
  status: booked, cancelled
page Plan
  widget Hall plan of Booking: 8 rows of 10 seats, tap to book
  stat Booked = count Booking where status = booked
`;
const CODE = `Here it is:\n\`\`\`html\n<div id="x"></div><script>app.watch(async () => {})</script>\n\`\`\``;
/** Answers in small pieces, like a stream. */
const model = (answer: (c: Call) => string | Promise<string>, calls: Call[] = []) =>
  async function* (c: Call) {
    calls.push(c);
    for (const part of (await answer(c)).match(/[\s\S]{1,9}/g) ?? []) yield part;
  };
const rows = async (u: Update, entity: string) =>
  (await u.tools["records"]!({ entity })) as Record<string, unknown>[];

describe("build", () => {
  it("shows a usable app first, then records, widget and review", async () => {
    const calls: Call[] = [];
    const seen: Update[] = [];
    const done = await build("a hall app", {
      onUpdate: (u) => seen.push(u),
      llm: model((c) => {
        if (c.task === "app") return APP;
        if (c.task === "widget") return CODE;
        if (c.task === "review")
          return "page Plan\n  # Lost the widget\npage Money\n  stat Shows = count Show";
        return /"Show"/.test(c.user)
          ? 'title,date\n"Romeo, and Juliet",2026-05-01\nHamlet,2026-05-08'
          : "show,guest,seat,status\nHamlet,Ann,12,booked\nMacbeth,Bob,x,gone";
      }, calls),
    });
    const usable = seen.find((u) => !u.isStreaming)!;
    expect(usable.app.pages.map((p) => p.name)).toEqual([
      "Plan",
      "Show",
      "Booking",
      "Show details",
    ]);
    expect(usable.response).toContain("on its way");
    expect(usable.response).not.toContain("Widget(");
    // Sessions for finished parts start while the app is still being written.
    expect(calls.findIndex((c) => c.task === "data")).toBeLessThan(
      calls.findIndex((c) => c.task === "review"),
    );
    expect(done.widgets).toEqual({
      "Hall plan": '<div id="x"></div><script>app.watch(async () => {})</script>',
    });
    expect(done.response).toContain("Widget(");
    // The review may add, but not take away.
    expect(done.brief).toContain("page Money");
    expect(done.brief).not.toContain("Lost");
    const [hamlet, bob] = await rows(done, "Booking");
    expect(hamlet).toMatchObject({ show: "2", guest: "Ann", seat: 12, status: "booked" });
    // Values that do not fit are replaced, and links always lead somewhere.
    expect(typeof bob!["seat"]).toBe("number");
    expect(["booked", "cancelled"]).toContain(bob!["status"]);
    expect(["1", "2"]).toContain(bob!["show"]);
  });

  it("keeps what people changed while records arrive", async () => {
    let arrive!: (csv: string) => void;
    const csv = new Promise<string>((r) => (arrive = r));
    let usable!: Update;
    const run = build("notes", {
      reviews: 0,
      llm: model((c) => (c.task === "app" ? "data Note\n  title*" : csv)),
      onUpdate: (u) => {
        if (usable || u.isStreaming) return;
        usable = u;
        void (async () => {
          await u.tools["save"]!({ entity: "Note", id: "1", values: { title: "Mine" } });
          await u.tools["remove"]!({ entity: "Note", id: "2" });
          await u.tools["save"]!({ entity: "Note", id: "", values: { title: "New" } });
          arrive("title\nA\nB\nC");
        })();
      },
    });
    const titles = (await rows(await run, "Note")).map((r) => r["title"]);
    expect(titles.sort()).toEqual(["C", "Mine", "New"]);
  });

  it("returns what it has when stopped, and survives failing sessions", async () => {
    const stop = new AbortController();
    const errors: string[] = [];
    const stopped = await build("x", {
      signal: stop.signal,
      llm: model((c) => {
        if (c.task === "app") return APP;
        setTimeout(() => stop.abort(), 5);
        return new Promise<string>(() => {});
      }),
    });
    expect(stopped.app.entities).toHaveLength(2);
    const failed = await build("x", {
      onError: (task) => errors.push(task),
      llm: model((c) => {
        if (c.task === "app") return APP;
        throw new Error("busy");
      }),
    });
    expect(failed.isStreaming).toBe(false);
    expect(new Set(errors)).toEqual(new Set(["data", "widget", "review"]));
  });

  it("programs a widget again when the review changes its description", async () => {
    const calls: Call[] = [];
    const done = await build("x", {
      records: 0,
      llm: model((c) => {
        if (c.task === "app") return APP;
        if (c.task === "review")
          return "page Plan\n  widget Hall plan of Booking: now with prices\n  stat Booked = count Booking where status = booked";
        return c.user.includes("prices") ? "<b>2</b><script>1</script>" : CODE;
      }, calls),
    });
    expect(done.widgets["Hall plan"]).toContain("<b>2</b>");
  });

  it("takes improved code only if fewer checks fail", async () => {
    const page = (n: number) => `<b>${n}</b><script>1</script>`;
    const problems: Record<string, string | undefined> = {
      [page(1)]: "a: x\nb: y",
      [page(2)]: "a: x\nc: z",
      [page(3)]: "a: x",
    };
    let n = 1;
    const asked: string[] = [];
    const done = await build("x", {
      records: 0,
      reviews: 3,
      llm: model((c) => {
        asked.push(c.task);
        if (c.task === "app") return APP;
        if (c.task === "test") return 'test("a", async () => {})';
        return c.task === "widget" ? page(n++) : "OK";
      }),
      check: async (html, _, tests) => (tests ? problems[html] : undefined),
    });
    expect(done.widgets["Hall plan"]).toBe(page(4));
    // Page 2 is refused; page 3 and then 4 are better.
    expect(asked.filter((t) => t === "widget")).toHaveLength(4);
  });

  it("repairs a widget that does not run, and never shows a broken one", async () => {
    let n = 0;
    const answers = ["<p><script>if (</script>", CODE, CODE];
    const done = await build("x", {
      reviews: 0,
      records: 0,
      llm: model((c) => (c.task === "app" ? APP : answers[n++]!)),
      check: async () => (n < 3 ? "x is not defined" : undefined),
    });
    expect([n, Object.keys(done.widgets)]).toEqual([3, ["Hall plan"]]);
  });
});

it("links records by the name they are shown with", async () => {
  const app = parse(
    "data Player\n  name\ndata Game\n  player -> Player\ndata Result\n  game -> Game\n  note",
  );
  app.entities[0]!.rows = [["Ann"], ["Bo"]];
  app.entities[1]!.rows = [["Bo"], ["Ann"]];
  app.entities[2]!.rows = [["Ann", "x"]];
  const result = await createStore(app)["records"]!({ entity: "Result" });
  expect(result).toMatchObject([{ game: "2" }]);
});

describe("merge", () => {
  it("accepts what adds and refuses what loses", () => {
    expect(merge(APP, "data Show\n  title*")).toBe(APP.trimEnd());
    expect(
      merge(APP, "data Booking\n  show -> Show\n  guest*\n  seat: number\n  status: booked"),
    ).toBe(APP);
    const app = parse(merge(APP, "OK then:\ndata Show\n  title*\n  date: date\n  price: money"));
    expect(app.entities.map((e) => e.name)).toEqual(["Show", "Booking"]);
    expect(app.entities[0]!.fields.map((f) => f.name)).toEqual(["title", "date", "price"]);
  });
});

it("adds a field called days to a date, and says what a filtered list shows", async () => {
  const app = parse(
    "data Job\n  name\n  start: date\n  days: number\n  finish = start + days\n  row A, 2026-01-30, 3\npage P\n  stat Last = max Job.finish\n  table Job where finish < 2026-02-03",
  );
  const result = await createStore(app)["aggregate"]!({
    entity: "Job",
    fn: "max",
    field: "finish",
    where: [],
  });
  expect(result).toMatchObject({ text: "2026-02-02" });
  expect(compile(app)).toContain('"Job: Finish < 2026-02-03"');
});

it("understands empty as a missing value, unless it is an option", async () => {
  const app = parse(
    "data Spot\n  name\ndata Guest\n  name\n  spot -> Spot\n  glass: empty, full\n  row Ann, , full\n  row Bo, A, empty\npage P\n  table Guest where spot is empty\n  table Guest where glass = empty",
  );
  const [free, dry] = app.pages[0]!.blocks as { where: object[] }[];
  const names = async (where: object[]) =>
    (
      (await createStore(app)["list"]!({ entity: "Guest", where })) as { rows: { name: string }[] }
    ).rows.map((r) => r.name);
  expect(await names(free!.where)).toEqual(["Ann"]);
  expect(await names(dry!.where)).toEqual(["Bo"]);
  expect(compile(app)).toContain('"Guest: no Spot"');
});

it("a review can replace stand-ins by a widget and keeps fields it forgot", () => {
  const before = `app Trainer
data Workout
  name*
  total time: number
page Timer
  stat Rounds = count Workout
  button Pause`;
  const widget = "  widget Timer of Workout: counts down";
  const after = merge(before, `data Workout\n  name*\n  rounds: number\npage Timer\n${widget}`);
  expect(after).toContain("total time: number");
  expect(after).toContain("rounds: number");
  expect(after).toContain(widget);
  expect(after).not.toContain("button Pause");
  // Without a new widget nothing may go.
  expect(merge(before, "page Timer\n  note Info: soon")).toBe(before);
});
