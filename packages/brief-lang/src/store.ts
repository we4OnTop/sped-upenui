/** In-memory tools (list/get/save/remove/aggregate) for a parsed app. Swap for real endpoints with the same shape. */
import { key, type App, type Cond, type Entity, type Field } from "./parse";

type Row = Record<string, string>;
const NAMES = ["Ava Martin", "Liam Chen", "Noah Schmidt", "Mia Rossi", "Zoe Dubois", "Omar Haddad", "Ella Novak", "Ivan Petrov", "Sara Lind", "Leo Costa"];
const ORGS = ["Northwind", "Acme", "Globex", "Initech", "Umbrella", "Hooli", "Stark", "Wayne", "Soylent", "Vandelay"];
const DAY = 86400000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Deterministic, so a rerender or a retry shows the same demo data. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function sample(e: Entity, f: Field, i: number, now: number): string {
  const r = hash(`${e.name}.${f.name}.${i}`);
  const person = /customer|client|contact|user|employee|patient|student|member|person|author|owner|assignee|doctor|teacher|candidate|lead|staff|guest|driver/i;
  switch (f.type) {
    case "enum": return f.options![r % f.options!.length]!;
    case "ref": return String((r % 8) + 1);
    case "bool": return String(r % 2 === 0);
    case "date": return iso(now + ((r % 75) - 45) * DAY);
    case "money": return String(((r % 480) + 20) * 10);
    case "percent": return String(r % 101);
    case "number": return /rating|stars|score/i.test(f.name) ? String((r % 5) + 1) : String((r % 95) + 5);
    case "email": return `${key(NAMES[i % 10]!)}@example.com`;
    case "phone": return `+1 555 01${String(r % 100).padStart(2, "0")}`;
    case "url": return "https://example.com";
    case "image": return "";
    case "long": return `Sample ${f.label.toLowerCase()} for ${e.name.toLowerCase()} ${i + 1}.`;
    default:
      if (/company|organi[sz]ation|vendor|supplier|account/i.test(f.name) || (/^name$/i.test(f.name) && /company|vendor|supplier|account/i.test(e.name))) return ORGS[i % 10]!;
      if (person.test(f.name) || (/name$/i.test(f.name) && person.test(e.name))) return NAMES[i % 10]!;
      return `${f === e.fields[0] ? e.name : f.label} ${i + 1}`;
  }
}

export function createStore(app: App, now = Date.now()) {
  const tables: Record<string, Row[]> = Object.create(null);
  let next = 100;
  for (const e of app.entities) {
    const given = e.rows.map((r, i) => ({ id: String(i + 1), ...Object.fromEntries(e.fields.map((f, k) => [f.name, r[k] ?? ""])) }));
    tables[e.name] = given.length ? given : Array.from({ length: 8 }, (_, i) => ({ id: String(i + 1), ...Object.fromEntries(e.fields.map((f) => [f.name, sample(e, f, i, now)])) }));
  }
  const entity = (name: unknown) => {
    const e = app.entities.find((x) => x.name === name);
    if (!e) throw new Error(`unknown entity: ${String(name)}`);
    return e;
  };
  const labelOf = (e: Entity, r?: Row): string => (r ? show(e.fields.find((f) => f.type === "text" || f.type === "ref") ?? e.fields[0], r) || `#${r["id"]}` : "–");
  const show = (f: Field | undefined, r: Row): string => {
    const v = f ? (r[f.name] ?? "") : "";
    if (!f || v === "") return "";
    if (f.type === "money") return `$${Number(v).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
    if (f.type === "percent") return `${v}%`;
    if (f.type === "bool") return v === "true" ? "Yes" : "No";
    if (f.type === "ref") return labelOf(entity(f.ref), tables[f.ref!]!.find((x) => x["id"] === v));
    if (f.type === "date") return v.slice(0, 10);
    return v;
  };
  const view = (e: Entity, r: Row) => ({ ...r, _label: labelOf(e, r), _: Object.fromEntries(e.fields.map((f) => [f.name, show(f, r)])) });
  const test = (e: Entity, r: Row, c: Cond & { first?: string }): boolean => {
    const f = e.fields.find((x) => x.name === c.field);
    let want = String(c.value ?? "");
    // Before anything is selected, a detail page shows the first record.
    if (c.first && !want) want = tables[c.first]?.[0]?.["id"] ?? "";
    if (/^today$/i.test(want)) want = iso(now);
    const raw = r[c.field] ?? "";
    if (f?.type === "ref" && !c.first) return (key(show(f, r)) === key(want) || raw === want) === (c.op !== "!=");
    const [a, b] = f && ["number", "money", "percent"].includes(f.type) ? [Number(raw), Number(want)] : [raw.toLowerCase(), want.toLowerCase()];
    switch (c.op) {
      case "!=": return a !== b;
      case ">": return a > b;
      case "<": return a < b;
      case ">=": return a >= b;
      case "<=": return a <= b;
      case "contains": return String(a).includes(String(b));
      default: return a === b;
    }
  };
  const select = (e: Entity, where: unknown) => tables[e.name]!.filter((r) => (Array.isArray(where) ? where : []).every((c) => test(e, r, c)));

  // The renderer awaits these; async keeps the shape of a real backend.
  const tools: Record<string, (args: Record<string, unknown>) => Promise<unknown>> = {
    async list(a) {
      const e = entity(a["entity"]);
      let rows = select(e, a["where"]);
      for (const [f, v] of Object.entries((a["filters"] as Row) ?? {})) if (v && v !== "all") rows = rows.filter((r) => r[f] === v);
      let shown = rows.map((r) => view(e, r));
      const s = String(a["search"] ?? "").toLowerCase();
      if (s) shown = shown.filter((r) => Object.values(r._).some((v) => v.toLowerCase().includes(s)));
      const f = e.fields.find((x) => x.name === a["sort"]);
      if (f) {
        const val = (r: (typeof shown)[number]) => (f.type === "ref" ? r._[f.name]! : ((r as Row)[f.name] ?? ""));
        shown.sort((x, y) => val(x).localeCompare(val(y), "en", { numeric: true }) * (a["desc"] ? -1 : 1));
      }
      return { rows: a["limit"] ? shown.slice(0, Number(a["limit"])) : shown };
    },
    async get(a) {
      const e = entity(a["entity"]);
      const r = tables[e.name]!.find((x) => x["id"] === String(a["id"])) ?? tables[e.name]![0];
      return r ? view(e, r) : { id: "", _: {}, _label: "Nothing here yet" };
    },
    async save(a) {
      const values = (a["values"] ?? {}) as Record<string, unknown>;
      // A free-standing form ("form:Settings") has no table; the host decides what to do with it.
      if (String(a["entity"]).startsWith("form:")) return { ok: true };
      const e = entity(a["entity"]);
      const clean = Object.fromEntries(e.fields.filter((f) => f.name in values).map((f) => {
        const v = values[f.name];
        return [f.name, v instanceof Date ? iso(v.getTime()) : String(v ?? "")];
      }));
      const row = tables[e.name]!.find((r) => r["id"] === String(a["id"]));
      if (a["id"] && !row) throw new Error(`${e.name} ${String(a["id"])} not found`);
      const missing = e.fields.find((f) => f.required && (row ? f.name in clean : true) && !clean[f.name]);
      if (missing) throw new Error(`${missing.label} is required`);
      if (row) Object.assign(row, clean);
      else tables[e.name]!.unshift({ id: String(next++), ...clean });
      return { ok: true };
    },
    async remove(a) {
      const e = entity(a["entity"]);
      tables[e.name] = tables[e.name]!.filter((r) => r["id"] !== String(a["id"]));
      return { ok: true };
    },
    async aggregate(a) {
      const e = entity(a["entity"]);
      const f = e.fields.find((x) => x.name === a["field"]);
      const by = e.fields.find((x) => x.name === a["by"]);
      const calc = (rs: Row[]) => {
        if (a["fn"] === "count" || !f) return rs.length;
        const ns = rs.map((r) => Number(r[f.name]) || 0);
        if (!ns.length) return 0;
        const sum = ns.reduce((x, y) => x + y, 0);
        return a["fn"] === "avg" ? Math.round((sum / ns.length) * 10) / 10 : a["fn"] === "min" ? Math.min(...ns) : a["fn"] === "max" ? Math.max(...ns) : sum;
      };
      const rows = select(e, a["where"]);
      const value = calc(rows);
      const text = f && a["fn"] !== "count" ? show(f, { [f.name]: String(value) }) : value.toLocaleString("en-US");
      if (!by) return { value, text, rows: [] };
      const groups = new Map<string, Row[]>((by.options ?? []).map((o) => [o, []]));
      for (const r of rows) {
        // Dates group by month.
        const k = by.type === "date" ? (r[by.name] ?? "").slice(0, 7) : show(by, r);
        groups.set(k, [...(groups.get(k) ?? []), r]);
      }
      const keys = [...groups.keys()];
      if (by.type === "date") keys.sort();
      return { value, text, rows: keys.map((k) => ({ label: k || "–", value: calc(groups.get(k)!) })) };
    },
  };
  return tools;
}
