import { createParser } from "@openuidev/lang-core";
import { describe, expect, it } from "vitest";
import { compile, createStore, findLoop, parse } from "../index";
import { openuiSchema } from "./schema";

const NOW = new Date(2026, 4, 13, 23, 30).getTime();
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const check = (src: string) => {
  const app = parse(src);
  const { meta } = createParser(openuiSchema).parse(compile(app));
  expect([meta.errors, meta.unresolved, meta.orphaned]).toEqual([[], [], []]);
  return app;
};

describe("names in any language", () => {
  it.each([
    ["German", "Mitglied", "Straße", "Höhe"],
    ["Japanese", "顧客", "名前", "電話"],
    ["digits and reserved words", "3D Model", "length", "constructor"],
  ])("%s", async (_, entity, a, b) => {
    const app = check(
      `app X\ndata ${entity}\n  ${a}*\n  ${b}: number\n  row Foo, 4\npage ${entity}\n  table ${entity}: ${a}, ${b}\n    where ${b} > 3\n  stat Total: sum of ${entity} ${b}`,
    );
    expect(app.warnings).toEqual([]);
    const e = app.entities[0]!;
    expect([e.label, ...e.fields.map((f) => f.label.toLowerCase())]).toEqual([
      entity,
      a.toLowerCase(),
      b.toLowerCase(),
    ]);
    const { rows } = (await createStore(app, NOW)["list"]!({ entity: e.name })) as Any;
    expect(rows[0]._[e.fields[0]!.name]).toBe("Foo");
  });
});

describe("pages", () => {
  it("keeps tab titles and content", () => {
    const app = check(
      "app X\npage A\n  tabs\n    tab One\n      text hello\n    tab Two\n      text bye",
    );
    expect(compile(app)).toMatch(/"One".*"hello".*"Two".*"bye"/);
  });
  it("respects brackets in stat arithmetic", () => {
    const app = check(
      "data T\n  name\n  a: number\n  b: number\npage P\n  stat Net: (sum of T a - sum of T b) / count of T",
    );
    expect(app.pages[0]!.blocks[0]).toMatchObject({ expr: "({0} - {1}) / {2}" });
  });
  it("lists records that have no visible short field", () => {
    check("data Note\n  body: long text\npage Notes\n  cards Note");
    check("data Note\n  photo: image\npage Notes\n  cards Note\n  table Note");
  });
  it("limits the lists and numbers beside an opened record to that record", () => {
    const out = compile(
      check(
        "data Team\n  name\ndata Match\n  home -> Team\n  away -> Team\n  goals: number\npage Teams\n  table Team\npage Team\n  detail Team\n  table Match\n  stat Goals: sum of Match goals",
      ),
    );
    expect(out.match(/field: "home\|away"/g)).toHaveLength(2);
    expect(out).toMatch(/@Set\(\$Match_home, q\w+\.id\)/);
  });
});

it("survives a formula that only names a function", () => {
  check("data A\n count\n x = count * 2");
});

it("survives lost or wrong indentation", () => {
  const app = check(`data Order
title*
status: new, paid
action Pay: status = paid where status = new
page Home
 stat New = count Line where status = new
 page Orders
 table Order
 action Undo: status = new where status = paid
 page Order details
 detail Order
  table Line where order = current
data Line
 order -> Order`);
  expect(app.warnings).toEqual([]);
  expect(app.entities[0]).toMatchObject({
    fields: [{ name: "title" }, { name: "status" }],
    actions: [{ label: "Pay" }],
  });
  expect(app.pages.map((p) => p.blocks.map((b) => b.kind).join())).toEqual([
    "stat",
    "table",
    "detail,table",
    "table",
  ]);
});

it("counts the record type that has the condition, and keeps actions with their table", () => {
  const app = check(
    "data Car\n plate\ndata Job\n car -> Car\n state: open, done\npage P\n stat Open = count Car where state = open\n table Job\n action Done: state = done\n button Redo -> state = open",
  );
  expect(app.pages[0]!.blocks).toMatchObject([
    { aggs: [{ entity: "Job" }] },
    { actions: [{ label: "Done" }, { label: "Redo" }] },
  ]);
});

describe("derived values", () => {
  const app = check(`data Room
  name
  rate: money
  row Blue, 100
data Stay
  room -> Room
  check in: date
  check out: date
  extras
  months
  nights = check out - check in
  total = nights * room.rate + extras
  review on = check in + months months
  row Blue, 2026-01-31, 2026-02-03, 20, 1
page Stays
  stat Income = sum Stay.total
  stat Extras = sum Stay.extras
  stat Extras % = (Extras / Income) * 100
  table Stay: room.rate, total, total - extras
    where room.rate > 50 and nights > 9 or rate = 100
  table Stay
    where nights > 5 or extras > 50`);
  it("handles dates, links, columns, stats of stats, and or across fields", async () => {
    expect(app.warnings).toEqual([]);
    const s = createStore(app, NOW);
    const list = async (i: number) =>
      ((await s["list"]!({ entity: "Stay", where: (app.pages[0]!.blocks[i] as Any).where })) as Any)
        .rows;
    const stay = app.entities[1]!;
    const shown = Object.fromEntries(stay.fields.map((f) => [f.label, f.name]));
    const [row] = await list(3);
    expect(
      ["Nights", "Total", "Review on", "Room.rate", "Total - extras"].map((l) => row._[shown[l]!]),
    ).toEqual(["3", "$320", "2026-02-28", "$100", "$300"]);
    expect(await list(4)).toEqual([]);
    expect(app.pages[0]!.blocks[2]).toMatchObject({ suffix: "%", expr: "(({0}) / ({1})) * 100" });
  });
});

it("adds up linked records, and groups through links", async () => {
  const app = check(`data Client
  name
  city
  row Ann, Rome
  row Bob, Oslo
data Invoice
  title
  client -> Client
  total = sum Line.price
  open = total - sum of Payment amount
  row A, Ann
  row B, Bob
data Line
  invoice -> Invoice
  price: money
  row A, 10
  row A, 5
  row B, 7
data Payment
  invoice -> Invoice
  amount
  row A, 4
page Home
  chart Sales = sum Invoice.total by client.city`);
  expect(app.warnings).toEqual([]);
  const s = createStore(app, NOW);
  const { rows } = (await s["list"]!({ entity: "Invoice" })) as Any;
  expect(rows.map((r: Any) => [r._.total, r.open])).toEqual([
    ["$15", "11"],
    ["$7", "7"],
  ]);
  const { entity, ...agg } = (app.pages[0]!.blocks[0] as Any).agg;
  expect(((await s["aggregate"]!({ entity, ...agg })) as Any).rows).toEqual([
    { label: "Rome", value: 15 },
    { label: "Oslo", value: 7 },
  ]);
});

it("gives numbers the right unit", () => {
  const out = compile(
    check(
      "data T\n km: number\n cost: money\n l: number\npage P\n stat A = sum T.cost / sum T.km\n stat B = sum T.l / sum T.km * 100\n stat Cost share = sum T.cost / sum T.cost * 100",
    ),
  );
  expect([...out.matchAll(/(".?") \+ @Round\(.*?\) \+ (".?")/g)].map((m) => m[1]! + m[2]!)).toEqual(
    ['"$"""', '""""', '"""%"'],
  );
});

it("accepts arithmetic on the left of a condition", async () => {
  const app = check(
    "data Plant\n name\n last watered: date\n interval days: number\n row Fern, 2026-05-01, 5\n row Moss, 2026-05-12, 5\npage P\n table Plant where last watered + interval days <= today",
  );
  expect(app.warnings).toEqual([]);
  const { rows } = (await createStore(app, NOW)["list"]!({
    entity: "Plant",
    where: (app.pages[0]!.blocks[0] as Any).where,
  })) as Any;
  expect(rows.map((r: Any) => r.name)).toEqual(["Fern"]);
});

it("never shows NaN, and charts plain values", async () => {
  const app = parse(
    "data Lift\n name\n weight: numb\n date: date\n mail: email\npage P\n stat Best = max Lift.weight\n stat Odd = sum Lift.mail\n chart line Weight over time = Lift.weight by date",
  );
  const [best, odd, chart] = app.pages[0]!.blocks as Any[];
  expect(chart).toMatchObject({
    kind: "chart",
    label: "Weight over time",
    agg: { fn: "avg", field: "weight", by: "date" },
  });
  const s = createStore(app, NOW);
  for (const a of [best.aggs[0], odd.aggs[0], chart.agg])
    expect(JSON.stringify(await s["aggregate"]!(a))).not.toMatch(/NaN|null/);
});

it("turns page buttons that change a record into row actions, once", () => {
  const app = check(
    "data Invoice\n no\n status: open, paid\n action Void: status = open\npage P\n table Invoice\n button Mark paid -> Invoice.status = paid where status = open\n button Mark paid -> Invoice.status = paid\n button Void -> P",
  );
  expect(app.pages[0]!.blocks).toMatchObject([
    { kind: "table", actions: [{ label: "Void" }, { label: "Mark paid" }] },
  ]);
});

it("drops forms that repeat the built-in dialogs", () => {
  const app = check(
    "data Member\n name\npage Members\n table Member\n form Add Member\n form Edit Member\npage Join\n form New Member\npage Edit\n form Edit Member",
  );
  expect(app.pages.map((p) => p.blocks.map((b) => b.kind).join())).toEqual([
    "table",
    "form",
    "table",
  ]);
});

describe("silence means default", () => {
  it("lists every record type, opens it with its linked records, and puts its actions on every listing", () => {
    const app = check(`data Car
  plate
data Job
  car -> Car
  state: open, done
  action Finish: state = done where state = open
page Home
  stat Open = count Car where Job.state = open
  table Job where state = open`);
    expect(app.pages.map((p) => p.name)).toEqual(["Home", "Car", "Job", "Car details"]);
    expect(app.pages[0]!.blocks).toMatchObject([
      { aggs: [{ entity: "Job" }] },
      { actions: [{ label: "Finish" }] },
    ]);
    expect(app.pages[2]!.blocks).toMatchObject([{ kind: "table", actions: [{ label: "Finish" }] }]);
  });
  it("adds nothing for records a page already shows or collects", () => {
    expect(
      parse(
        "data Plan\n  name\ndata Message\n  text\npage Home\n  cards Plan readonly\n  form Message",
      ).pages,
    ).toHaveLength(1);
  });
});

describe("conditions and values", () => {
  const app = parse(`data Task
  title
  due: date
  stock: number
  status: todo, doing, done
  row A, 2026-05-13, 5, todo
  row B, 2026-05-20, 0, Done
  row C, , 1, doing
page P
  table Task
    where status = todo or doing
  table Task
    where due <= today + 3
  table Task
    where status is not done, stock > 0
    action Use one: stock = stock - 1
  table Task
    where due this month`);
  const names = async (i: number) => {
    const { rows } = (await createStore(app, NOW)["list"]!({
      entity: "Task",
      where: (app.pages[0]!.blocks[i] as Any).where,
    })) as Any;
    return rows.map((r: Any) => r.title).join("");
  };
  it("understands or, relative dates, is not, and ranges", async () => {
    expect(app.warnings).toEqual([]);
    expect([await names(0), await names(1), await names(2), await names(3)]).toEqual([
      "AC",
      "A",
      "AC",
      "AB",
    ]);
  });
  it("calculates in row actions, checks guards, and stores local dates", async () => {
    const s = createStore(app, NOW);
    await s["save"]!({ entity: "Task", id: "1", values: { stock: "stock - 1", due: "today" } });
    const { rows } = (await s["list"]!({
      entity: "Task",
      guards: { a0: [{ field: "stock", op: ">", value: "4" }] },
    })) as Any;
    expect(rows[0]).toMatchObject({ stock: "4", due: "2026-05-13T00:00", _can: { a0: false } });
  });
  it("sorts numbers as numbers and choices in their given order", async () => {
    const s = createStore(app, NOW);
    const order = async (sort: string) =>
      ((await s["list"]!({ entity: "Task", sort })) as Any).rows.map((r: Any) => r.title).join("");
    expect([await order("stock"), await order("status")]).toEqual(["BCA", "ACB"]);
  });
});

it("finds where a model starts over or repeats itself, and nothing else", () => {
  const ok = "data A\n  x\npage P\n  card One\n    - Email\n  card Two\n    - Email\n";
  expect(findLoop(ok)).toBe(-1);
  expect(findLoop(ok + "data A\n  x\n")).toBe(ok.length);
  expect(findLoop(ok + "  form A\n  form B\n  form A\n")).toBe(
    (ok + "  form A\n  form B\n").length,
  );
  const copies = [1, 2, 3, 4].map((i) => `page Copy${i}\n  box\n`);
  expect(findLoop(ok + copies.join(""))).toBe((ok + copies[0]!).length);
  expect(findLoop(ok + "  # a\n  # b\n  # a\n  # b\n")).toBe((ok + "  # a\n  # b\n").length);
});

it("stays linear on long whitespace", () => {
  const t = performance.now();
  parse(`data X\n  a${" ".repeat(50000)}b\npage P\n  table X${" ".repeat(50000)}where a = 1`);
  expect(performance.now() - t).toBeLessThan(500);
});
