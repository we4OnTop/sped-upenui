/**
 * Builds an app in steps that only ever add to it, so it can be used, or stopped, at any time:
 * the app itself, then in parallel sample records, widgets and a review against the request.
 */
import { compile } from "./compile";
import { cells, findLoop, isHeader, key, parse, type App, type Block, type Entity } from "./parse";
import { DATA_PROMPT, PROMPT, TEST_PROMPT, WIDGET_PROMPT } from "./prompt";
import { createStore } from "./store";

export interface Call {
  /** For choosing a model or a reasoning setting: "widget" and "test" are code, "data" is easy. */
  task: "app" | "data" | "widget" | "test" | "review";
  system: string;
  user: string;
  signal?: AbortSignal;
}
export interface Update {
  app: App;
  /** OpenUI Lang for <Renderer>. */
  response: string;
  /** The same object in every update; records people changed are kept. */
  tools: ReturnType<typeof createStore>;
  /** The app itself is still being written. */
  isStreaming: boolean;
  brief: string;
  widgets: Record<string, string>;
}
export interface BuildOptions {
  llm: (call: Call) => AsyncIterable<string>;
  onUpdate?: (update: Update) => void;
  /** Tries a widget, also with `tests`; returns its problems, one per line. In a browser: `checkWidget`. */
  check?: (html: string, app: App, tests?: string) => Promise<string | undefined>;
  /** Rounds of comparing the app with the request, and of testing and repairing each widget. */
  reviews?: number;
  /** Sample records per type. */
  records?: number;
  /** Stops all sessions; `build` then returns what it has. */
  signal?: AbortSignal;
  onError?: (task: Call["task"], error: unknown) => void;
}

/** Everything a user could miss if it were gone. */
function facts(app: App): Set<string> {
  const res = new Set<string>();
  for (const e of app.entities) {
    res.add(e.name);
    for (const f of e.fields) {
      res.add(`${e.name}.${f.name}`);
      f.options?.forEach((o) => res.add(`${e.name}.${f.name}=${key(o)}`));
    }
    e.actions.forEach((a) => res.add(`${e.name}!${key(a.label)}`));
  }
  for (const p of app.pages) {
    // Pages the compiler adds for a record type move when another page lists it.
    const auto = app.entities.some((e) => p.name === e.label || p.name === `${e.label} details`);
    if (!auto) res.add(`page ${key(p.name)}`);
    const count: Record<string, number> = {};
    const walk = (bs: Block[]) => {
      for (const b of bs) {
        if (b.kind === "widget") res.add(`widget ${key(b.title)}`);
        else if (!(auto && "actions" in b))
          res.add(`${key(p.name)} ${b.kind} ${(count[b.kind] = (count[b.kind] ?? 0) + 1)}`);
        if ("kids" in b) walk(b.kids);
      }
    };
    walk(p.blocks);
  }
  return res;
}

const split = (src: string): string[] => {
  const res: string[] = [];
  for (const line of src.trimEnd().split("\n")) {
    if (!res.length || isHeader(line.trim(), line.search(/\S/))) res.push(line);
    else res[res.length - 1] += `\n${line}`;
  }
  return res;
};
/** The field or action a line of a data section is about. */
const subject = (line: string) => key(line.split(/[*:=]|->/)[0]!);
/**
 * Adds or replaces the sections of `patch`, except those that would lose something. Fields the patch
 * leaves out are kept. A page may lose blocks to a new widget: they stood in for it.
 */
export function merge(brief: string, patch: string): string {
  const name = (section: string) => key(section.split("\n")[0]!);
  for (let s of split(patch)) {
    const type = /^\W*(data|page)\b/i.exec(s)?.[1]!.toLowerCase();
    if (!type) continue;
    const parts = split(brief);
    const at = parts.findIndex((x) => name(x) === name(s));
    if (at >= 0 && type === "data") {
      const has = new Set(s.split("\n").map(subject));
      const kept = parts[at]!.split("\n").filter((l) => l.trim() && !has.has(subject(l)));
      s = [s.trimEnd(), ...kept].join("\n");
    }
    if (at < 0) parts.push(s);
    else parts[at] = s;
    const next = parts.join("\n");
    const [a, b] = [parse(brief), parse(next)];
    const [had, has] = [facts(a), facts(b)];
    const gained = [...has].some((x) => x.startsWith("widget ") && !had.has(x));
    const own = `${name(s).slice(4)} `;
    if (
      b.warnings.length <= a.warnings.length &&
      [...had].every((x) => has.has(x) || (type === "page" && gained && x.startsWith(own)))
    )
      brief = next;
  }
  return brief;
}

const describe = (e: Entity) =>
  `${e.name}: ${e.fields
    .map(
      (f) =>
        `${f.name} (${f.ref ? `id of ${f.ref}` : f.options ? f.options.map((o) => `"${o}"`).join(" | ") : f.type}${f.required ? ", required" : ""}${f.formula ? ", calculated, read-only" : ""})`,
    )
    .join(", ")}`;

/** Only the code: models like to wrap it in a fence or a sentence. */
const code = (s: string) =>
  s
    .replace(/^[\s\S]*?```\w*\n/, "")
    .replace(/\n```[\s\S]*$/, "")
    .replace(/^[^<]*(?=<)/, "")
    .trim();
const compiles = (js: string): string | undefined => {
  try {
    // The frame runs it in an async function. This only compiles it.
    new Function(`return async () => {${js}\n}`);
  } catch (e) {
    if (e instanceof SyntaxError) return `syntax error: ${e.message}`;
  }
  return undefined;
};
function syntax(html: string): string | undefined {
  const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)];
  if (!scripts.length) return "there is no complete <script>";
  return scripts.map((m) => compiles(m[1]!)).find(Boolean);
}

export async function build(request: string, options: BuildOptions): Promise<Update> {
  const { llm, onUpdate, check, reviews = 1, records = 10, signal, onError } = options;
  let brief = "";
  let isStreaming = true;
  let revision = 0;
  const widgets: Record<string, string> = {};
  const rows = new Map<string, Record<string, string>[]>();
  const tools = createStore(parse(""));
  let last!: Update;

  const publish = async () => {
    const app = parse(brief);
    for (const e of app.entities)
      e.rows = (rows.get(e.name) ?? []).map((r) => e.fields.map((f) => r[f.name]));
    await tools["adopt"]!({ app });
    last = {
      app,
      response: compile(app, { widgets, revision }),
      tools,
      isStreaming,
      brief,
      widgets: { ...widgets },
    };
    onUpdate?.(last);
  };
  const ask = async (task: Call["task"], system: string, user: string) => {
    let text = "";
    for await (const part of llm({ task, system, user, signal })) text += part;
    signal?.throwIfAborted();
    return text;
  };

  // ── Sample records: one session per type, after the types it links to ──
  const filling = new Map<string, Promise<void>>();
  const fill = (e: Entity) => {
    const parents = e.fields.flatMap((f) => (f.ref && filling.has(f.ref) ? [f.ref] : []));
    const run = async () => {
      await Promise.all(parents.map((p) => filling.get(p)));
      const known = async (name: string) =>
        ((await tools["records"]!({ entity: name })) as { label: string }[]).map((r) => r.label);
      const fields = e.fields.filter(
        (f) => !f.formula && f.type !== "image" && (!f.ref || parents.includes(f.ref)),
      );
      const columns = await Promise.all(
        fields.map(async (f) =>
          f.ref
            ? `${f.label}: one of ${(await known(f.ref)).join(" | ")}`
            : `${f.label}: ${f.options ? `one of ${f.options.join(" | ")}` : f.type === "bool" ? "yes or no" : f.type}`,
        ),
      );
      const csv = await ask(
        "data",
        DATA_PROMPT,
        `Request: ${request}\n\nToday is ${new Date().toDateString()}. Write ${records} records of "${e.label}" with these columns:\n${columns.join("\n")}`,
      );
      const lines = csv
        .replace(/^```.*$/gm, "")
        .split("\n")
        .filter((l) => l.trim())
        .map(cells);
      const head = lines[0]?.map(key) ?? [];
      const at = fields.map((f) => head.findIndex((h) => h === key(f.label) || h === key(f.name)));
      const named = at.some((i) => i >= 0);
      const data = lines
        .slice(named ? 1 : 0)
        .filter((l) => l.length > 1 || fields.length === 1)
        .slice(0, records * 2)
        .map((l) =>
          Object.fromEntries(
            fields.flatMap((f, i) => {
              const v = l[named ? at[i]! : i];
              return v === undefined ? [] : [[f.name, v]];
            }),
          ),
        );
      if (!data.length) return;
      rows.set(e.name, data);
      revision++;
      await publish();
    };
    filling.set(
      e.name,
      run().catch((error) => onError?.("data", error)),
    );
  };

  // ── Widgets: one session each ──
  const programming = new Map<string, { text: string; done: Promise<void> }>();
  const program = (w: Extract<Block, { kind: "widget" }>, app: App) => {
    const earlier = programming.get(w.title)?.done;
    const run = async () => {
      await earlier;
      const task = `The app was requested like this:\n${request}\n\nRecord types:\n${app.entities.map(describe).join("\n")}\n\nProgram this part: ${w.title}\n${w.text}`;
      let current = widgets[w.title] ?? "";
      const accept = async (html: string) => {
        widgets[w.title] = current = html;
        await publish();
      };
      const attempt = async (user: string): Promise<string | undefined> => {
        const html = code(await ask("widget", WIDGET_PROMPT, user));
        const problem = syntax(html) ?? (await check?.(html, app));
        signal?.throwIfAborted();
        if (problem) return `${html}\n\nThis code does not work: ${problem}`;
        await accept(html);
        return undefined;
      };
      // The review may have changed what an existing widget has to do.
      let broken = await attempt(
        current
          ? `${task}\n\nThis is the current code for an earlier description:\n${current}`
          : task,
      );
      for (let i = 0; broken && i < 2; i++)
        broken = await attempt(`${task}\n\n${broken}\nOutput the whole corrected code.`);
      if (broken || !check || !reviews) return;
      // Rereading its own code told a model nothing. Failed checks do, and they show whether a change helps.
      // The checks have to know the records they will meet.
      await Promise.all(filling.values());
      // A newer description makes this code obsolete.
      if (programming.get(w.title)?.text !== w.text) return;
      const filled = last.app;
      const store = createStore(filled);
      const sample = await Promise.all(
        app.entities.map(async (e) => {
          const all = (await store["records"]!({ entity: e.name })) as object[];
          return `${e.name}, ${all.length} records, the first ones:\n${all
            .slice(0, 4)
            .map((x) => JSON.stringify(x))
            .join("\n")}`;
        }),
      );
      const tests = (
        await ask(
          "test",
          TEST_PROMPT,
          `${task}\n\nThis is its code:\n${current}\n\nEvery check starts with these sample records:\n${sample.join("\n")}`,
        )
      ).replace(/^\s*```.*$/gm, "");
      if (compiles(tests)) return;
      let failed = await check(current, filled, tests);
      for (let i = 0; failed && i < reviews; i++) {
        const html = code(
          await ask(
            "widget",
            WIDGET_PROMPT,
            `${task}\n\nThis is the current code:\n${current}\n\nThese checks were run on it:\n${tests}\n\nThey failed with:\n${failed}\n\nA check can be wrong. Where the code is wrong, correct it and output the whole code. If only the checks are wrong, output only OK.`,
          ),
        );
        if (syntax(html)) continue;
        const left = await check(html, filled, tests);
        signal?.throwIfAborted();
        if ((left?.split("\n").length ?? 0) >= failed.split("\n").length) continue;
        failed = left;
        await accept(html);
      }
    };
    programming.set(w.title, {
      text: w.text,
      done: run().catch((error) => onError?.("widget", error)),
    });
  };

  let described: Record<string, string> = {};
  /** Starts sessions for parts that are complete, while the rest is still being written. */
  const launch = (app: App) => {
    app.entities.forEach((e, i) => {
      const complete = !isStreaming || i < app.entities.length - 1 || /^page\b/im.test(brief);
      if (records && complete && !filling.has(e.name)) fill(e);
    });
    const now: typeof described = {};
    const walk = (bs: Block[]) => {
      for (const b of bs) {
        if (b.kind === "widget") {
          now[b.title] = b.text;
          if (
            programming.get(b.title)?.text !== b.text &&
            (!isStreaming || described[b.title] === b.text)
          )
            program(b, app);
        }
        if ("kids" in b) walk(b.kids);
      }
    };
    app.pages.forEach((p) => walk(p.blocks));
    described = now;
  };

  const work = async () => {
    let text = "";
    try {
      for await (const part of llm({ task: "app", system: PROMPT, user: request, signal })) {
        if (signal?.aborted) break;
        text += part;
        const lines = text.slice(0, text.lastIndexOf("\n") + 1);
        if (lines.length <= brief.length) continue;
        const loop = findLoop(lines);
        brief = loop < 0 ? lines : lines.slice(0, loop);
        await publish();
        launch(last.app);
        if (loop >= 0) break;
      }
      if (findLoop(`${text}\n`) < 0) brief = text;
    } catch (error) {
      // Half an app is better than none.
      if (!brief) throw error;
      onError?.("app", error);
    }
    signal?.throwIfAborted();
    isStreaming = false;
    await publish();
    launch(last.app);
    const review = async () => {
      for (let i = 0; i < reviews; i++) {
        const before = brief;
        const warned = last.app.warnings.map((w) => `- ${w.message}`).join("\n");
        const patch = await ask(
          "review",
          PROMPT,
          `${request}\n\nThe app for this request already exists:\n${before}\n\n${warned && `Reading it caused these warnings:\n${warned}\n\n`}Go through the request point by point. A note or a button without effect does not do what was asked: what the other blocks cannot do needs a widget. If something is missing or wrong, output only the data and page sections that must be added or changed, each one complete. If nothing is missing, output only OK.`,
        );
        const loop = findLoop(`${patch}\n`);
        brief = merge(before, loop < 0 ? patch : patch.slice(0, loop));
        if (brief === before) return;
        await publish();
        launch(last.app);
      }
    };
    await review().catch((error) => onError?.("review", error));
    await Promise.all([...filling.values(), ...[...programming.values()].map((p) => p.done)]);
  };
  const stopped = new Promise<void>((done) => {
    if (signal?.aborted) done();
    else signal?.addEventListener("abort", () => done(), { once: true });
  });
  await publish();
  await Promise.race([
    work().catch((error) => {
      if (!signal?.aborted) throw error;
    }),
    stopped,
  ]);
  return last;
}
