/** Brief source -> AST. Every line parses to something: unknown lines become text plus a warning. */

export type FieldType =
  | "text" | "long" | "email" | "url" | "phone" | "number" | "money"
  | "percent" | "date" | "bool" | "image" | "enum" | "ref";

export interface Field {
  name: string;
  label: string;
  type: FieldType;
  required: boolean;
  options?: string[];
  ref?: string;
  default?: string;
}
export interface Entity {
  name: string;
  fields: Field[];
  rows: string[][];
}
export interface Cond {
  field: string;
  op: string;
  value: string;
}
export interface Agg {
  fn: "count" | "sum" | "avg" | "min" | "max";
  entity: string;
  field?: string;
  where: Cond[];
  by?: string;
}
export interface Action {
  kind: "page" | "new" | "url" | "set" | "none";
  target: string;
  sets?: Cond[];
}
export interface RowAction {
  label: string;
  sets: Cond[];
  where: Cond[];
}
export type Block =
  | { kind: "text"; text: string }
  | { kind: "note"; variant: "info" | "warning" | "success" | "error"; title: string; text: string }
  | { kind: "stat"; label: string; /** Aggregates in `expr` appear as {0}, {1}... */ expr: string; aggs: Agg[]; type: FieldType }
  | { kind: "chart"; shape: "bar" | "line" | "area" | "pie" | "hbar"; label: string; agg: Agg }
  | {
      kind: "table" | "cards" | "board" | "detail";
      entity: string;
      fields: string[];
      by?: string;
      where: Cond[];
      sort?: { field: string; desc: boolean };
      limit?: number;
      readonly: boolean;
      actions: RowAction[];
    }
  | { kind: "form"; title: string; entity?: string; fields: Field[] }
  | { kind: "button"; label: string; action: Action }
  | { kind: "steps" | "faq"; items: { title: string; text: string }[] }
  | { kind: "row" | "card" | "tabs"; title: string; kids: Block[] }
  | { kind: "tab"; title: string; kids: Block[] };

export interface Page {
  name: string;
  blocks: Block[];
}
export interface App {
  title: string;
  entities: Entity[];
  pages: Page[];
  warnings: { line: number; message: string }[];
}

interface Line {
  n: number;
  text: string;
  indent: number;
  kids: Line[];
}

const TYPES: Record<string, FieldType> = {
  text: "text", string: "text", str: "text", name: "text", title: "text", time: "text",
  long: "long", longtext: "long", textarea: "long", markdown: "long", notes: "long", multiline: "long",
  email: "email", url: "url", link: "url", phone: "phone", tel: "phone",
  number: "number", int: "number", integer: "number", float: "number", decimal: "number", num: "number", rating: "number",
  money: "money", currency: "money", price: "money", usd: "money",
  percent: "percent", percentage: "percent",
  date: "date", datetime: "date", timestamp: "date", day: "date",
  bool: "bool", boolean: "bool", checkbox: "bool", toggle: "bool", switch: "bool", yesno: "bool",
  image: "image", photo: "image", avatar: "image",
};

/** Used only when a field has no explicit type, so the model can leave the obvious ones out. */
function inferType(name: string): FieldType {
  const n = name.toLowerCase();
  if (/e-?mail/.test(n)) return "email";
  if (/phone|mobile/.test(n)) return "phone";
  if (/(url|website|link)$/.test(n)) return "url";
  if (/^(is|has)[A-Z_]/.test(name) || /^(active|enabled|done|completed|archived|published)$/.test(n)) return "bool";
  if (/(date|due|deadline|birthday|_at)$|[a-z]At$/i.test(name) || /^(start|end|joined|created|updated)$/.test(n)) return "date";
  if (/price|amount|cost|salary|revenue|budget|balance|total|fee/.test(n)) return "money";
  if (/percent|progress/.test(n)) return "percent";
  if (/count|quantity|qty|stock|age$|hours|minutes|duration|rating|score|capacity|points|calories|weight/.test(n)) return "number";
  if (/description|notes?$|bio$|body|content|comment|message|summary|address|instructions/.test(n)) return "long";
  if (/image|photo|avatar/.test(n)) return "image";
  return "text";
}

export const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** Words that differ only by a common English plural ending compare equal. */
const stem = (s: string) =>
  key(s).replace(/ies$/, "y").replace(/(ss|sh|ch|x)es$/, "$1").replace(/([^s])s$/, "$1");
export const same = (a: string, b: string) => stem(a) === stem(b);

export function label(s: string): string {
  const w = s.replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/_/g, " ").trim();
  return w.charAt(0).toUpperCase() + w.slice(1);
}
const unquote = (s: string) => s.trim().replace(/^(["'`])(.*)\1$/s, "$2").trim();
const camel = (s: string) =>
  unquote(s).replace(/[\s-]+(\S)/g, (_, c: string) => c.toUpperCase()).replace(/[^\p{L}\p{N}_]/gu, "");
const list = (s: string) =>
  s.replace(/^[[(]|[\])]$/g, "").split(/\s*[,|]\s*/).map(unquote).filter(Boolean);

function toTree(src: string): Line[] {
  const top: Line[] = [];
  const stack: Line[] = [];
  src.split(/\r?\n/).forEach((raw, i) => {
    const text = raw.trim();
    if (!text || /^```/.test(text) || /^(\/\/|---$)/.test(text)) return;
    const indent = raw.replace(/\t/g, "  ").search(/\S/);
    const line: Line = { n: i + 1, text, indent, kids: [] };
    // Section headers are top-level wherever they are indented.
    const section = /^#*\s*(app|data|page)\b\s*:?\s*\S/i.test(text) && (indent === 0 || /^(data|page)\b/i.test(text));
    while (stack.length && (section || stack[stack.length - 1]!.indent >= indent)) stack.pop();
    (stack.length ? stack[stack.length - 1]!.kids : top).push(line);
    stack.push(line);
  });
  return top;
}

function parseField(src: string): Field | null {
  let s = src.replace(/^[-*•]\s+/, "").trim();
  let required = false;
  s = s.replace(/\s*(\*|[,(]?\s*\brequired\b\s*\)?)/gi, () => ((required = true), " ")).trim();
  s = s.replace(/[,(]?\s*\boptional\b\s*\)?/gi, "").replace(/\?(?=\s|:|$)/, "").trim();
  const m = /^([^:|>=]+?)\s*(?::\s*(.*)|(->\s*.*))$/.exec(s) ?? /^(\S+)\s*(.*)$/.exec(s);
  if (!m) return null;
  const name = camel(m[1]!);
  if (!name) return null;
  let spec = (m[2] ?? m[3] ?? "").trim();
  let def: string | undefined;
  spec = spec.replace(/\s*(?:=|\bdefault\b:?)\s*([^,|]+)$/i, (_, d: string) => ((def = unquote(d)), "")).trim();
  spec = spec.replace(/^enum\b\s*:?\s*/i, "");
  const f: Field = { name, label: label(name), type: "text", required };
  if (def) f.default = def;
  const ref = /^(?:->|ref\b|link to\b)\s*:?\s*(\w+)/i.exec(spec);
  if (ref) return { ...f, type: "ref", ref: ref[1]! };
  const typed = TYPES[key(spec)] ?? (/^long/i.test(spec) ? "long" : undefined);
  if (typed) return { ...f, type: typed };
  const opts = /[,|]/.test(spec) ? list(spec) : [];
  if (opts.length > 1) return { ...f, type: "enum", options: opts };
  // One capitalised word may name an entity; resolve() turns it into a ref or back into text.
  if (/^[A-Z]\w*$/.test(spec)) return { ...f, type: "ref", ref: spec };
  return { ...f, type: spec ? "text" : inferType(name) };
}

const OPS: Record<string, string> = { "=": "==", "==": "==", is: "==", "!=": "!=", "<>": "!=", ">": ">", "<": "<", ">=": ">=", "<=": "<=", contains: "contains" };
function parseConds(s: string): Cond[] {
  return s.split(/\s+and\s+|\s*(?:,|&&)\s*/i).flatMap((c) => {
    const m = /^\(?\s*([\w.]+)\s*(>=|<=|!=|<>|==?|>|<|\bis\b|\bcontains\b)\s*(.+?)\s*\)?$/i.exec(c.trim());
    if (m) return [{ field: m[1]!.split(".").pop()!, op: OPS[m[2]!.toLowerCase()]!, value: unquote(m[3]!) }];
    const flag = /^(not\s+)?(\w+)$/i.exec(c.trim());
    return flag ? [{ field: flag[2]!, op: "==", value: flag[1] ? "false" : "true" }] : [];
  });
}

const AGG = /\b(count|sum|avg|average|mean|min|max)\b\s*(?:of\s+)?\(?\s*([A-Za-z_]\w*)(?:\s*\.\s*(\w+))?((?:\s*\)?\s*where\s+(?:(?!\s+by\s+|\s[-+*/]\s).)+))?\s*\)?/gi;
function parseAggs(s: string): { expr: string; aggs: Agg[] } {
  const aggs: Agg[] = [];
  const expr = s.replace(AGG, (_, fn: string, entity: string, field?: string, where?: string) => {
    const f = fn.toLowerCase().replace(/average|mean/, "avg") as Agg["fn"];
    aggs.push({ fn: f, entity, field, where: where ? parseConds(where.replace(/^[\s)]*where\s+/i, "").replace(/\)\s*$/, "")) : [] });
    return `{${aggs.length - 1}}`;
  });
  return { expr: expr.trim(), aggs };
}

function parseAction(s: string): Action {
  const t = unquote(s.replace(/^(go to|open|goto|page)\s+/i, ""));
  const add = /^(?:new|add|create)\s+(\w+)/i.exec(t);
  if (add) return { kind: "new", target: add[1]! };
  if (/^(https?:|mailto:)/i.test(t)) return { kind: "url", target: t };
  return { kind: t ? "page" : "none", target: t };
}

const KEYWORDS = /^(text|note|info|warning|success|error|stat|kpi|metric|chart|table|cards|list|grid|board|kanban|detail|details|form|button|steps|faq|row|columns|card|section|tabs|tab|divider)\b(?!\s*[.!?]|')/i;

function parseBlocks(lines: Line[], app: App): Block[] {
  const out: Block[] = [];
  const text = (t: string) => {
    const last = out[out.length - 1];
    // Consecutive markdown lines are one paragraph/list, so bullets stay together.
    if (last?.kind === "text") last.text += "\n" + t;
    else out.push({ kind: "text", text: t });
  };
  for (const l of lines) {
    const line = l.text.replace(/^[-*•]\s+(?=(stat|chart|table|cards|board|detail|form|button|tabs?|card|row)\b)/i, "");
    const m = KEYWORDS.exec(line);
    if (!m) {
      text(line);
      l.kids.forEach((k) => text(k.text));
      continue;
    }
    const kw = m[1]!.toLowerCase();
    const rest = line.slice(m[0].length).replace(/^\s*:\s*/, "").trim();
    const items = () => l.kids.map((k) => {
      const [title, ...t] = k.text.replace(/^([-*•]|\d+[.)])\s+/, "").split(/\s*(?::|\?|\s[—–|-]\s)\s*/);
      const q = kw === "faq" && k.text.includes("?");
      return { title: unquote(title!) + (q ? "?" : ""), text: unquote([t.join(" "), ...k.kids.map((c) => c.text)].filter(Boolean).join(" ")) };
    });
    switch (kw) {
      case "text":
        text(unquote(rest));
        l.kids.forEach((k) => text(k.text));
        break;
      case "note": case "info": case "warning": case "success": case "error": {
        const v = /^(info|warning|success|error)\b:?\s*/i.exec(rest);
        const body = [rest.slice(v?.[0].length ?? 0), ...l.kids.map((k) => k.text)].join(" ").trim();
        const [title, ...t] = body.split(/:\s+/);
        out.push({ kind: "note", variant: (v?.[1]?.toLowerCase() ?? (kw === "note" ? "info" : kw)) as "info", title: t.length ? unquote(title!) : "", text: unquote(t.length ? t.join(": ") : title!) });
        break;
      }
      case "stat": case "kpi": case "metric": {
        const eq = /^(.*?)\s*(?:=|:)\s*(.+)$/.exec(rest);
        const { expr, aggs } = parseAggs(eq ? eq[2]! : rest);
        // A literal ("99.9%") is kept as text; {n} plus arithmetic is evaluated.
        out.push({ kind: "stat", label: unquote(eq?.[1] || rest), expr, aggs, type: "number" });
        break;
      }
      case "chart": {
        const shape = /\b(bar|line|area|pie|donut|hbar|column)\b\s*/i.exec(rest)?.[1]?.toLowerCase() ?? "bar";
        const body = rest.replace(new RegExp(`^${shape}\\b\\s*:?\\s*`, "i"), "");
        const by = /\s+by\s+([\w.]+)/i.exec(body);
        const eq = /^([^=]*?)\s*(?::|=)\s*((?:count|sum|avg|average|mean|min|max)\b.*)$/i.exec(body);
        const agg = parseAggs((eq ? eq[2]! : body).replace(by?.[0] ?? "\0", " ")).aggs[0];
        if (!agg) {
          app.warnings.push({ line: l.n, message: `chart needs "count X by field" or "sum X.field by field"` });
          break;
        }
        agg.by = by?.[1]!.split(".").pop();
        const auto = `${agg.fn === "count" ? label(agg.entity) : label(agg.field ?? agg.entity)}${agg.by ? ` by ${label(agg.by).toLowerCase()}` : ""}`;
        out.push({ kind: "chart", shape: ({ donut: "pie", column: "bar" }[shape] ?? shape) as "bar", label: unquote(eq?.[1] || auto), agg });
        break;
      }
      case "table": case "cards": case "list": case "grid": case "board": case "kanban": case "detail": case "details": {
        const all = [rest, ...l.kids.filter((k) => !/^(action|button)\b/i.test(k.text)).map((k) => (/^(where|sort|limit|by|read-?only)\b/i.test(k.text) ? k.text : `: ${k.text.replace(/^(fields|columns)\s*:?\s*/i, "")}`))].join(" ");
        const take = (re: RegExp) => re.exec(all)?.[1]?.trim();
        const end = "(?=\\s+(?:where|sort(?:ed)?|limit|by|read-?only)\\b|\\s*:|$)";
        const where = take(new RegExp(`\\bwhere\\s+(.+?)${end}`, "i"));
        const sort = /\bsort(?:ed)?\s+(?:by\s+)?(-?)(\w+)(?:\s+(desc|asc)\w*)?/i.exec(all);
        const head = all.replace(/\s+(where|sort(ed)?|limit|by|read-?only)\b[^:]*/gi, "");
        const [ent, ...cols] = head.split(/[\s:(]+/);
        const names = list(cols.join(" ").replace(/\)$/, "")).flatMap((c) => (/,/.test(head) ? [camel(c)] : c.split(/\s+/)));
        out.push({
          kind: ({ list: "cards", grid: "cards", kanban: "board", details: "detail" }[kw] ?? kw) as "table",
          entity: ent!,
          fields: names.filter(Boolean),
          by: take(/(?<!sort(?:ed)?\s)\bby\s+(\w+)/i),
          where: where ? parseConds(where) : [],
          sort: sort ? { field: sort[2]!, desc: !!sort[1] || /desc/i.test(sort[3] ?? "") } : undefined,
          limit: Number(take(/\blimit\s+(\d+)/i)) || undefined,
          readonly: /\bread-?only\b/i.test(all),
          actions: l.kids.flatMap((k) => {
            const a = /^(?:action|button)\s+(.+?)\s*(?::|->)\s*(?:set\s+)?(.+?)(?:\s+where\s+(.+))?$/i.exec(k.text);
            const sets = a ? parseConds(a[2]!).filter((c) => c.op === "==") : [];
            if (sets.length) return [{ label: unquote(a![1]!), sets, where: a![3] ? parseConds(a![3]) : [] }];
            if (/^(action|button)\b/i.test(k.text)) app.warnings.push({ line: k.n, message: `row action needs "action Label: field = value"` });
            return [];
          }),
        });
        break;
      }
      case "form":
        out.push({ kind: "form", title: unquote(rest) || "Form", fields: l.kids.map((k) => parseField(k.text)).filter((f) => f !== null) });
        break;
      case "button": {
        const [lab, ...to] = rest.split(/\s*(?:->|=>)\s*/);
        out.push({ kind: "button", label: unquote(lab!), action: parseAction(to.join(" ")) });
        break;
      }
      case "steps": case "faq":
        out.push({ kind: kw, items: items() });
        break;
      case "row": case "columns":
        out.push({ kind: "row", title: "", kids: parseBlocks(l.kids, app) });
        break;
      case "tabs":
        out.push({ kind: "tabs", title: "", kids: parseBlocks(l.kids.map((k) => (/^tab\b/i.test(k.text) ? k : { ...k, text: `tab ${k.text}` })), app) });
        break;
      case "tab": {
        const tab: Block = { kind: "tab", title: unquote(rest), kids: parseBlocks(l.kids, app) };
        const last = out[out.length - 1];
        // `tab` without a `tabs` parent still groups with its neighbours.
        if (last?.kind === "tabs" && !lines.some((x) => x.kids === l.kids && x !== l) && last.title === "\0") last.kids.push(tab);
        else out.push({ kind: "tabs", title: "\0", kids: [tab] });
        break;
      }
      case "card": case "section":
        out.push({ kind: "card", title: unquote(rest), kids: parseBlocks(l.kids, app) });
        break;
      case "divider":
        text("---");
        break;
    }
  }
  return out;
}

export function parse(src: string): App {
  const app: App = { title: "App", entities: [], pages: [], warnings: [] };
  const loose: Line[] = [];
  for (const l of toTree(src)) {
    const m = /^#*\s*(app|data|page)\b\s*:?\s*(.*)$/i.exec(l.text);
    const kw = m?.[1]!.toLowerCase();
    const name = unquote(m?.[2] ?? "");
    if (kw === "app" && name) app.title = name;
    else if (kw === "data" && name) {
      const [n, inline] = name.split(/\s*[:(]\s*/, 2);
      const e: Entity = { name: camel(n!), fields: [], rows: [] };
      const specs = inline && /,/.test(inline) ? inline.replace(/\)$/, "").split(/\s*,\s*/) : [];
      for (const k of [...specs, ...l.kids.map((x) => x.text)]) {
        const row = /^rows?\b:?\s+(.*,.*)$/i.exec(k);
        if (row) e.rows.push((row[1]!.match(/"[^"]*"|[^,]+/g) ?? []).map(unquote));
        else {
          const f = parseField(k);
          if (f && f.name !== "id" && !e.fields.some((x) => x.name === f.name)) e.fields.push(f);
        }
      }
      // A repeated section replaces the earlier one, which is how edits and parallel fills merge.
      const at = app.entities.findIndex((x) => same(x.name, e.name));
      if (at < 0) app.entities.push(e);
      else app.entities[at] = e;
    } else if (kw === "page" && name) {
      const p: Page = { name, blocks: parseBlocks(l.kids, app) };
      const at = app.pages.findIndex((x) => key(x.name) === key(name));
      if (at < 0) app.pages.push(p);
      else app.pages[at] = p;
    } else loose.push(l);
  }
  if (loose.length) {
    // Blocks written without a page header still render.
    const blocks = parseBlocks(loose, app);
    if (app.pages[0]) app.pages[0].blocks.unshift(...blocks);
    else app.pages.push({ name: "Home", blocks });
  }
  resolve(app);
  return app;
}

/** Bind every name to a declared entity/field; drop and report what cannot be bound. */
function resolve(app: App) {
  const warn = (message: string) => app.warnings.push({ line: 0, message });
  const entity = (n: string) => app.entities.find((e) => same(e.name, n));
  const field = (e: Entity, n: string) =>
    e.fields.find((f) => same(f.name, n)) ??
    e.fields.find((f) => f.ref && (key(n).startsWith(key(f.name)) || same(f.ref, n)));

  for (const e of app.entities)
    for (const f of e.fields)
      if (f.type === "ref") {
        const t = entity(f.ref!);
        if (t) f.ref = t.name;
        else {
          warn(`${e.name}.${f.name} refers to unknown data "${f.ref}"; using text`);
          f.type = "text";
          delete f.ref;
        }
      }

  const conds = (e: Entity, cs: Cond[]) =>
    cs.flatMap((c) => {
      const f = field(e, c.field);
      if (!f) return warn(`${e.name} has no field "${c.field}"`), [];
      // Enum values compare by the declared spelling.
      return [{ ...c, field: f.name, value: f.options?.find((o) => key(o) === key(c.value)) ?? c.value }];
    });
  const bindAgg = (a: Agg): boolean => {
    let e = entity(a.entity);
    if (!e) {
      // "sum value" with no entity: accept it if exactly one entity has that field.
      const own = app.entities.filter((x) => field(x, a.entity));
      if (own.length === 1) {
        e = own[0]!;
        a.field = a.entity;
      }
    }
    if (!e) return warn(`unknown data "${a.entity}"`), false;
    a.entity = e.name;
    a.where = conds(e, a.where);
    for (const k of ["field", "by"] as const)
      if (a[k]) {
        const f = field(e, a[k]!) ?? (k === "by" && /^(month|week|day|year|date)$/i.test(a[k]!) ? e.fields.find((x) => x.type === "date") : undefined);
        if (!f) warn(`${e.name} has no field "${a[k]}"`);
        a[k] = f?.name;
      }
    if (a.fn !== "count" && !a.field) a.fn = "count";
    return true;
  };

  const walk = (blocks: Block[]): Block[] =>
    blocks.filter((b) => {
      if ("kids" in b) {
        b.kids = walk(b.kids);
        return b.kids.length > 0 || !!b.title;
      }
      if (b.kind === "stat") {
        const ok = b.aggs.every(bindAgg);
        const a = b.aggs[0];
        const t = a?.field && entity(a.entity)?.fields.find((f) => f.name === a.field)?.type;
        if (a && t && b.aggs.every((x) => x.fn !== "count")) b.type = b.expr.includes("/") && b.aggs.length > 1 ? "number" : t;
        return ok;
      }
      if (b.kind === "chart") {
        if (!bindAgg(b.agg)) return false;
        const e = entity(b.agg.entity)!;
        b.agg.by ??= (e.fields.find((f) => f.type === "enum") ?? e.fields.find((f) => f.type === "date") ?? e.fields[0])?.name;
        return !!b.agg.by;
      }
      if (b.kind === "form") {
        const e = entity(b.title.replace(/^(new|add|create)\s+/i, ""));
        if (e && !b.fields.length) b.entity = e.name;
        else if (!b.fields.length) return warn(`form "${b.title}" has no fields`), false;
        b.fields.forEach((f) => {
          const t = f.ref && entity(f.ref);
          if (t) f.ref = t.name;
          else if (f.type === "ref") f.type = "text";
        });
        return true;
      }
      if (b.kind === "button") {
        const { action: a } = b;
        const e = a.kind === "new" ? entity(a.target) : undefined;
        const p = a.kind === "page" ? app.pages.find((x) => same(x.name, a.target)) : undefined;
        if (e) a.target = e.name;
        else if (p) a.target = p.name;
        else if (a.kind !== "url" && a.kind !== "none") {
          warn(`button "${b.label}" points to unknown "${a.target}"`);
          b.action = { kind: "none", target: "" };
        }
        return true;
      }
      if ("entity" in b && "actions" in b) {
        let e = entity(b.entity);
        if (!e) {
          if (!b.fields.length) return warn(`unknown data "${b.entity}"`), false;
          // A table with columns is enough to declare the entity it shows.
          warn(`"${b.entity}" was not declared; created from its columns`);
          e = { name: camel(b.entity), fields: b.fields.map((n) => ({ name: n, label: label(n), type: inferType(n), required: false })), rows: [] };
          app.entities.push(e);
        }
        const ent = e;
        b.entity = ent.name;
        b.fields = [...new Set(b.fields.flatMap((n) => {
          const f = field(ent, n);
          if (!f) warn(`${ent.name} has no field "${n}"`);
          return f ? [f.name] : [];
        }))];
        b.where = conds(ent, b.where);
        b.actions = b.actions.map((a) => ({ ...a, sets: conds(ent, a.sets), where: conds(ent, a.where) })).filter((a) => a.sets.length);
        if (b.sort) {
          const f = field(ent, b.sort.field);
          if (f) b.sort.field = f.name;
          else delete b.sort;
        }
        if (b.kind === "board") {
          const f = (b.by && field(ent, b.by)) || ent.fields.find((x) => x.type === "enum");
          if (f?.type === "enum") b.by = f.name;
          else {
            warn(`board ${ent.name} needs a field with fixed options`);
            b.kind = "cards";
          }
        }
      }
      return true;
    });
  for (const p of app.pages) p.blocks = walk(p.blocks);

  // Silence means default: data without pages, or a page without blocks, gets the standard CRUD screen.
  const crud = (e: Entity): Block => ({ kind: "table", entity: e.name, fields: [], where: [], readonly: false, actions: [] });
  if (!app.pages.length) app.pages = app.entities.map((e) => ({ name: label(e.name), blocks: [crud(e)] }));
  for (const p of app.pages)
    if (!p.blocks.length) {
      const e = entity(p.name);
      if (e) p.blocks.push(crud(e));
    }
}
