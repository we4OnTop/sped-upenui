/** In-memory tools (list/get/save/remove/aggregate) for a parsed app. Swap for real endpoints with the same shape. */
import { key, type App, type Cond, type Entity, type Field } from "./parse";

type Row = Record<string, string>;
const NAMES = [
  "Ava Martin",
  "Liam Chen",
  "Noah Schmidt",
  "Mia Rossi",
  "Zoe Dubois",
  "Omar Haddad",
  "Ella Novak",
  "Ivan Petrov",
  "Sara Lind",
  "Leo Costa",
];
const ORGS = [
  "Northwind",
  "Acme",
  "Globex",
  "Initech",
  "Umbrella",
  "Hooli",
  "Stark",
  "Wayne",
  "Soylent",
  "Vandelay",
];
const DAY = 86400000;
/** Calendar date in the user's time zone. */
const iso = (t: number | Date) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const isNumber = (f?: Field) => !!f && ["number", "money", "percent"].includes(f.type);
const amount = (v: string) => Number(v.replace(/[$€£,%\s]/g, ""));

/** Deterministic, so a rerender or a retry shows the same demo data. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h ^ (h >>> 13)) >>> 0;
}

function sample(e: Entity, f: Field, i: number, now: number): string {
  const r = hash(`${e.name}.${f.name}.${i}`);
  const person =
    /customer|client|contact|user|employee|patient|student|member|mitglied|person|author|owner|assignee|doctor|teacher|trainer|candidate|lead|staff|guest|driver|tenant|volunteer|therapist|agent/i;
  const org = /company|organi[sz]ation|vendor|supplier|account|firma/i;
  switch (f.type) {
    case "enum":
      return f.options![r % f.options!.length]!;
    case "ref":
      return String((r % 8) + 1);
    case "bool":
      return String(r % 2 === 0);
    case "date":
      return iso(now + ((r % 75) - 45) * DAY);
    case "money":
      return String(((r % 480) + 20) * (/salary|rent|budget|deal|revenue/i.test(f.name) ? 10 : 1));
    case "percent":
      return String(r % 101);
    case "number":
      return /rating|stars|score/i.test(f.name) ? String((r % 5) + 1) : String((r % 60) + 1);
    case "email":
      return `${NAMES[i % 10]!.toLowerCase().replace(" ", ".")}@example.com`;
    case "phone":
      return `+1 555 01${String(r % 100).padStart(2, "0")}`;
    case "url":
      return "https://example.com";
    case "image":
      return "";
    case "long":
      return `Sample ${f.label.toLowerCase()} for ${e.label.toLowerCase()} ${i + 1}.`;
    default:
      if (/time$|uhrzeit/i.test(f.name))
        return `${String(8 + (r % 10)).padStart(2, "0")}:${r % 2 ? "00" : "30"}`;
      if (org.test(f.name) || (/^name$/i.test(f.name) && org.test(e.name))) return ORGS[i % 10]!;
      if (person.test(f.name) || (/name$/i.test(f.name) && person.test(e.name)))
        return NAMES[i % 10]!;
      return `${f === e.fields[0] ? e.label : f.label} ${i + 1}`;
  }
}

/** + - * / and parentheses over numbers and field paths. Never evaluates code. */
export function calculate(formula: string, get: (path: string) => number): number {
  const t = formula.match(/[A-Za-z_][\w.]*|\d+(?:\.\d+)?|[-+*/()]/g) ?? [];
  let i = 0;
  const atom = (): number => {
    const x = t[i++];
    if (x === "-") return -atom();
    if (x === "(") {
      const v = sum();
      i++;
      return v;
    }
    return x === undefined || /^[+*/)]$/.test(x) ? 0 : /^\d/.test(x) ? Number(x) : get(x);
  };
  const product = (): number => {
    let v = atom();
    while (t[i] === "*" || t[i] === "/")
      v = t[i++] === "*" ? v * atom() : ((d) => (d ? v / d : 0))(atom());
    return v;
  };
  const sum = (): number => {
    let v = product();
    while (t[i] === "+" || t[i] === "-") v = t[i++] === "+" ? v + product() : v - product();
    return v;
  };
  return Math.round(sum() * 100) / 100;
}

export function createStore(app: App, now = Date.now()) {
  const tables: Record<string, Row[]> = Object.create(null);
  /** Demo records nobody has edited; only these may be replaced. */
  const demo = new WeakSet<Row>();
  const removed = new Set<string>();
  const written: Record<string, string> = Object.create(null);
  let next = 100;
  const entity = (name: unknown) => {
    const e = app.entities.find((x) => x.name === name);
    if (!e) throw new Error(`unknown entity: ${String(name)}`);
    return e;
  };
  /** First and last day meant by "today", "today + 7", "this month" or a plain date. */
  const range = (v: string): [string, string] => {
    const d = new Date(now);
    const [y, m, day] = [d.getFullYear(), d.getMonth(), d.getDate()];
    const span = (a: Date, b: Date): [string, string] => [iso(a), iso(b)];
    const offset = /^(?:today|now|tomorrow|yesterday) ?(?:([-+]) ?(\d+))?/i.exec(v);
    if (offset) {
      const n =
        Number(`${offset[1] ?? ""}${offset[2] ?? 0}`) +
        (/^tom/i.test(v) ? 1 : /^yes/i.test(v) ? -1 : 0);
      return span(new Date(y, m, day + n), new Date(y, m, day + n));
    }
    if (/^this week/i.test(v))
      return span(
        new Date(y, m, day - ((d.getDay() + 6) % 7)),
        new Date(y, m, day - ((d.getDay() + 6) % 7) + 6),
      );
    if (/^this month/i.test(v)) return span(new Date(y, m, 1), new Date(y, m + 1, 0));
    if (/^this year/i.test(v)) return [`${y}-01-01`, `${y}-12-31`];
    return [v.slice(0, 10), v.slice(0, 10)];
  };
  /** Stored form of a value from a form, a row action or a `row` line. */
  const normal = (f: Field, v: unknown, row?: Row): string => {
    const s = v instanceof Date ? iso(v) : String(v ?? "").trim();
    if (f.type === "date")
      return /^\d{4}-\d\d-\d\d$/.test(s) || !s
        ? s
        : /^(today|now|tomorrow|yesterday)/i.test(s)
          ? range(s)[0]
          : Number.isNaN(Date.parse(s))
            ? ""
            : iso(new Date(s));
    if (f.type === "enum") return f.options!.find((o) => key(o) === key(s)) ?? s;
    if (f.type === "bool") return String(/^(true|yes|on|1|ja|x)$/i.test(s));
    if (isNumber(f) && s) {
      // "stock = stock - 1" in a row action.
      if (row && /[A-Za-z]/.test(s)) return String(calculate(s, (p) => Number(row[p]) || 0));
      return Number.isNaN(amount(s)) ? "" : String(amount(s));
    }
    return s;
  };

  /** A value from a `row` line; what does not fit the field becomes a sample value. */
  const cell = (e: Entity, f: Field, i: number, v?: string) => {
    if (f.formula) return "";
    if (v === undefined) return sample(e, f, i, now);
    const s = normal(f, v);
    return v && (!s || (f.type === "enum" && !f.options!.includes(s))) ? sample(e, f, i, now) : s;
  };
  /** Take over a new version of the app: records stay, demo records may get better ones. */
  const adopt = (to: App) => {
    app = to;
    for (const e of app.entities) {
      const old = tables[e.name];
      const rows = JSON.stringify(e.rows);
      if (old && (rows === written[e.name] || !e.rows.length)) {
        for (const r of old)
          for (const f of e.fields)
            r[f.name] ??= demo.has(r) ? cell(e, f, Number(r["id"]) - 1) : "";
        continue;
      }
      written[e.name] = rows;
      const kept = (old ?? []).filter((r) => !demo.has(r));
      const fresh = Array.from({ length: e.rows.length || 8 }, (_, i): Row => ({
        id: String(i + 1),
        ...Object.fromEntries(e.fields.map((f, k) => [f.name, cell(e, f, i, e.rows[i]?.[k])])),
      })).filter(
        (r) => !kept.some((k) => k["id"] === r["id"]) && !removed.has(`${e.name} ${r["id"]}`),
      );
      fresh.forEach((r) => demo.add(r));
      tables[e.name] = [...kept, ...fresh];
    }
    // `row` lines name linked records by their text; sample links must exist.
    for (const e of app.entities)
      for (const f of e.fields.filter((x) => x.ref))
        for (const r of tables[e.name]!.filter((x) => demo.has(x))) {
          const v = r[f.name]!;
          const others = tables[f.ref!]!;
          if (!v || others.some((o) => o["id"] === v)) continue;
          const hit = others.find(
            (o) =>
              key(labelOf(entity(f.ref), o)) === key(v) ||
              Object.entries(o).some(([k, x]) => k !== "id" && key(x) !== "" && key(x) === key(v)),
          );
          r[f.name] =
            (hit ?? others[hash(`${e.name}.${f.name}.${r["id"]}`) % others.length])?.["id"] ?? "";
        }
  };
  const labelOf = (e: Entity, r: Row | undefined, depth = 0): string => {
    if (!r) return "–";
    const f =
      e.fields.find((x) => x.type === "text") ??
      e.fields.find((x) => x.type !== "ref" && x.type !== "image") ??
      e.fields[0];
    // Records without a text of their own (a loan) are named after what they link to.
    const refs = e.fields.some((x) => x.type === "text")
      ? []
      : e.fields.filter((x) => x.ref).slice(0, 2);
    return (
      (depth < 2 && refs.length
        ? refs.map((x) => show(x, r, depth + 1)).join(" · ")
        : f && f.type !== "ref"
          ? show(f, r)
          : "") || `#${r["id"]}`
    );
  };
  const show = (f: Field, r: Row, depth = 0): string => {
    const v = r[f.name] ?? "";
    if (v === "") return "";
    if (f.type === "money")
      return `${Number(v) < 0 ? "-" : ""}$${Math.abs(Number(v)).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
    if (f.type === "percent") return `${v}%`;
    if (f.type === "bool") return v === "true" ? "Yes" : "No";
    if (f.type === "ref")
      return labelOf(
        entity(f.ref),
        tables[f.ref!]!.find((x) => x["id"] === v),
        depth,
      );
    return v;
  };
  /** Raw value of a field; formulas are evaluated here so every tool sees them. */
  const raw = (e: Entity, f: Field, r: Row, depth = 0): string => {
    if (!f.formula || depth > 5) return r[f.name] ?? "";
    const at = (path: string): [Field?, string?] => {
      if (path === "today") return [{ type: "date" } as Field, iso(now)];
      const [a, b, c] = path.split(".") as [string, string?, string?];
      if (b && tables[b] && !e.fields.some((y) => y.name === a)) {
        // sum.Line.total: over the records that link to this one.
        const child = entity(b);
        const links = child.fields.filter((y) => y.ref === e.name);
        const y = child.fields.find((z) => z.name === c);
        const rows = tables[b]!.filter((x) => links.some((l) => x[l.name] === r["id"]));
        const vs = y ? rows.map((x) => Number(raw(child, y, x, depth + 1)) || 0) : [];
        const sum = vs.reduce((p, q) => p + q, 0);
        const v =
          a === "count"
            ? rows.length
            : !vs.length
              ? 0
              : a === "avg"
                ? sum / vs.length
                : a === "min"
                  ? Math.min(...vs)
                  : a === "max"
                    ? Math.max(...vs)
                    : sum;
        return [{ type: "number" } as Field, String(Math.round(v * 100) / 100)];
      }
      const x = e.fields.find((y) => y.name === a)!;
      if (!b) return [x, raw(e, x, r, depth + 1)];
      const other = entity(x.ref);
      const row = tables[other.name]!.find((y) => y["id"] === r[a]);
      const y = other.fields.find((z) => z.name === b)!;
      return [y, row && raw(other, y, row, depth + 1)];
    };
    // "device.location"
    if (/^[\w.]+$/.test(f.formula)) {
      const [x, v = ""] = at(f.formula);
      return x?.ref ? show(x, { [x.name]: v }) : v;
    }
    const num = (path: string): number => {
      const [x, v = ""] = at(path);
      // Dates count in days, so check out - check in is the number of nights.
      return x?.type === "date" ? Math.round(Date.parse(v) / DAY) || 0 : Number(v) || 0;
    };
    if (f.type !== "date") return String(calculate(f.formula, num));
    const [, from, sign, by, unit] = /^(\S+) ([-+]) (\S+) (\w+)$/.exec(f.formula)!;
    const start = at(from!)[1];
    if (!start) return "";
    const n = (/^\d/.test(by!) ? Number(by) : num(by!)) * (sign === "-" ? -1 : 1);
    const [y, m, d] = start.split("-").map(Number) as [number, number, number];
    if (unit === "day" || unit === "week")
      return iso(new Date(y, m - 1, d + n * (unit === "week" ? 7 : 1)));
    // The last day of a shorter month: 31 January + 1 month is 28 February.
    const months = m - 1 + n * (unit === "year" ? 12 : 1);
    return iso(new Date(y, months, Math.min(d, new Date(y, months + 1, 0).getDate())));
  };
  const full = (e: Entity, r: Row): Row =>
    e.fields.some((f) => f.formula)
      ? { ...r, ...Object.fromEntries(e.fields.map((f) => [f.name, raw(e, f, r)])) }
      : r;

  const test = (e: Entity, r: Row, c: Cond): boolean => {
    if (c.any) return c.any.some((g) => g.every((x) => test(e, r, x)));
    // "home|away": any of the links to the opened record.
    if (c.field.includes("|"))
      return c.field.split("|").some((field) => test(e, r, { ...c, field }));
    const f = e.fields.find((x) => x.name === c.field);
    if (!f) return true;
    if (Array.isArray(c.value))
      return c.value.some((value) => test(e, r, { ...c, op: "==", value })) === (c.op === "in");
    const v = r[f.name] ?? "";
    const want = String(c.value ?? "");
    if (c.op === "contains") return show(f, r).toLowerCase().includes(want.toLowerCase());
    if (f.type === "ref") return (v === want || key(show(f, r)) === key(want)) === (c.op !== "!=");
    if (c.op === "==" || c.op === "!=") {
      const [from, to] = f.type === "date" && want ? range(want) : ["", ""];
      const eq =
        f.type === "date" && want
          ? v >= from && v <= to
          : isNumber(f) && want
            ? Number(v) === amount(want)
            : v.toLowerCase() === want.toLowerCase();
      return eq === (c.op === "==");
    }
    // An empty value is neither before nor after anything.
    if (v === "") return false;
    const [a, from, to] =
      f.type === "date" ? [v, ...range(want)] : [Number(v), amount(want), amount(want)];
    return c.op === ">" ? a > to : c.op === "<" ? a < from : c.op === ">=" ? a >= from : a <= to;
  };
  const select = (e: Entity, where: unknown) =>
    tables[e.name]!.map((r) => full(e, r)).filter((r) =>
      (Array.isArray(where) ? where : []).every((c) => test(e, r, c)),
    );
  const view = (e: Entity, r: Row, guards: unknown) => ({
    ...r,
    // Local midnight, so date pickers do not shift the day.
    ...Object.fromEntries(
      e.fields
        .filter((f) => f.type === "date" && r[f.name])
        .map((f) => [f.name, `${r[f.name]}T00:00`]),
    ),
    _label: labelOf(e, r),
    _: Object.fromEntries(e.fields.map((f) => [f.name, show(f, r)])) as Row,
    _can: Object.fromEntries(
      Object.entries((guards ?? {}) as Record<string, Cond[]>).map(([k, cs]) => [
        k,
        cs.every((c) => test(e, r, c)),
      ]),
    ),
  });

  adopt(app);

  // The renderer awaits these; async keeps the shape of a real backend.
  const tools: Record<string, (args: Record<string, unknown>) => Promise<unknown>> = {
    async list(a) {
      const e = entity(a["entity"]);
      const s = String(a["search"] ?? "").toLowerCase();
      const filters = Object.entries((a["filters"] as Row) ?? {}).filter(([, v]) => v && v !== "*");
      const rows = select(e, a["where"]).filter(
        (r) =>
          filters.every(([f, v]) => r[f] === v) &&
          (!s || e.fields.some((f) => show(f, r).toLowerCase().includes(s))),
      );
      const f = e.fields.find((x) => x.name === a["sort"]);
      if (f) {
        const by = (r: Row) =>
          f.type === "enum"
            ? f.options!.indexOf(r[f.name]!)
            : isNumber(f)
              ? Number(r[f.name])
              : show(f, r).toLowerCase();
        rows.sort((x, y) => {
          const [p, w] = [by(x), by(y)];
          return (p < w ? -1 : p > w ? 1 : 0) * (a["desc"] ? -1 : 1);
        });
      }
      return {
        rows: rows.slice(0, Number(a["limit"]) || undefined).map((r) => view(e, r, a["guards"])),
      };
    },
    async get(a) {
      const e = entity(a["entity"]);
      // Before anything is opened, and after the opened record is deleted, show the first one.
      const r = tables[e.name]!.find((x) => x["id"] === String(a["id"])) ?? tables[e.name]![0];
      return r
        ? view(e, full(e, r), a["guards"])
        : { id: "none", _: {}, _can: {}, _label: "Nothing here yet" };
    },
    async save(a) {
      const values = (a["values"] ?? {}) as Record<string, unknown>;
      // A free-standing form ("form:Settings") has no table; the host decides what to do with it.
      if (String(a["entity"]).startsWith("form:")) return { ok: true };
      const e = entity(a["entity"]);
      const row = tables[e.name]!.find((r) => r["id"] === String(a["id"]));
      if (a["id"] && !row) throw new Error(`${e.label} ${String(a["id"])} not found`);
      const clean: Row = Object.fromEntries(
        e.fields
          .filter((f) => f.name in values && !f.formula)
          .map((f) => [f.name, normal(f, values[f.name], row)]),
      );
      const missing = e.fields.find(
        (f) => f.required && (!row || f.name in clean) && !clean[f.name],
      );
      if (missing) throw new Error(`${missing.label} is required`);
      const id = row?.["id"] ?? String(next++);
      if (row) demo.delete(Object.assign(row, clean));
      else {
        const empty = Object.fromEntries(e.fields.map((f) => [f.name, ""]));
        tables[e.name]!.unshift({ ...empty, ...clean, id });
      }
      return { ok: true, id };
    },
    async remove(a) {
      const e = entity(a["entity"]);
      tables[e.name] = tables[e.name]!.filter((r) => r["id"] !== String(a["id"]));
      removed.add(`${e.name} ${String(a["id"])}`);
      return { ok: true };
    },
    /** Plain records for widgets: numbers, booleans and ids instead of display text. */
    async records(a) {
      const e = entity(a["entity"]);
      return tables[e.name]!.map((r) => {
        const all = full(e, r);
        return {
          id: r["id"],
          label: labelOf(e, r),
          ...Object.fromEntries(
            e.fields.map((f) => {
              const v = all[f.name] ?? "";
              return [
                f.name,
                v === "" ? null : isNumber(f) ? Number(v) : f.type === "bool" ? v === "true" : v,
              ];
            }),
          ),
        };
      });
    },
    /** For the host, while the app is being improved: `{ app }` is the next version. */
    async adopt(a) {
      adopt(a["app"] as App);
      return { ok: true };
    },
    async aggregate(a) {
      const e = entity(a["entity"]);
      const f = e.fields.find((x) => x.name === a["field"]);
      const by = e.fields.find((x) => x.name === a["by"]);
      const calc = (rs: Row[]): number | string => {
        if (a["fn"] === "count" || !f) return rs.length;
        const vs = rs.map((r) => r[f.name]!).filter((v) => v !== "");
        if (!vs.length) return 0;
        if (f.type === "date") return vs.sort()[a["fn"] === "min" ? 0 : vs.length - 1]!;
        const ns = vs.map(Number).filter((x) => !Number.isNaN(x));
        if (!ns.length) return 0;
        const sum = Math.round(ns.reduce((x, y) => x + y, 0) * 100) / 100;
        return a["fn"] === "avg"
          ? Math.round((sum / ns.length) * 10) / 10
          : a["fn"] === "min"
            ? Math.min(...ns)
            : a["fn"] === "max"
              ? Math.max(...ns)
              : sum;
      };
      const rows = select(e, a["where"]);
      const value = calc(rows);
      const text =
        f && a["fn"] !== "count"
          ? show(f, { [f.name]: String(value) })
          : value.toLocaleString("en-US");
      if (!by) return { value, text, rows: [] };
      const groups = new Map<string, Row[]>((by.options ?? []).map((o) => [o, []]));
      for (const r of rows) {
        // Dates group by month.
        const k = by.type === "date" ? (r[by.name] ?? "").slice(0, 7) : show(by, r);
        groups.set(k, [...(groups.get(k) ?? []), r]);
      }
      const keys = [...groups.keys()];
      if (by.type === "date") keys.sort();
      return {
        value,
        text,
        rows: keys.map((k) => ({ label: k || "–", value: calc(groups.get(k)!) })),
      };
    },
  };
  return tools;
}
