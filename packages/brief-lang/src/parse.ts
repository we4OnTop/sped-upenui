/**
 * Brief source -> AST. Every line parses to something: unknown lines become text.
 *
 * Order matters: `data` sections are read first and every name gets an ASCII id, so page lines are
 * parsed against known names ("due date", "Größe", "created by") instead of guessing word borders.
 */

export type FieldType =
  | "text"
  | "long"
  | "email"
  | "url"
  | "phone"
  | "number"
  | "money"
  | "percent"
  | "date"
  | "bool"
  | "image"
  | "enum"
  | "ref";

export interface Field {
  /** Unique ASCII id; `label` keeps what the model wrote. */
  name: string;
  label: string;
  type: FieldType;
  required: boolean;
  options?: string[];
  ref?: string;
  default?: string;
  /** Arithmetic over other fields ("quantity * product.price"); read-only. */
  formula?: string;
  /** Exists only because a page refers to it; not part of the default columns. */
  derived?: boolean;
}
export interface Entity {
  name: string;
  label: string;
  fields: Field[];
  /** Sample records, one value per field; undefined: the store makes one up. */
  rows: (string | undefined)[][];
  /** Buttons on every editable listing of this record type. */
  actions: RowAction[];
}
export interface Cond {
  /** Record type the model wrote before the dot, if any. */
  of?: string;
  field: string;
  op: "==" | "!=" | ">" | "<" | ">=" | "<=" | "contains" | "in" | "not in";
  value: string | string[];
  /** Alternatives across fields: any of these groups. The fields above are then unused. */
  any?: Cond[][];
}
export interface Agg {
  fn: "count" | "sum" | "avg" | "min" | "max";
  entity: string;
  field?: string;
  where: Cond[];
  by?: string;
}
export interface Action {
  kind: "page" | "new" | "url" | "none";
  target: string;
}
export interface RowAction {
  label: string;
  sets: Cond[];
  where: Cond[];
}
export interface Listing {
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
export type Block =
  | Listing
  | { kind: "text"; text: string }
  | { kind: "note"; variant: "info" | "warning" | "success" | "error"; title: string; text: string }
  /** `expr` is arithmetic over {0}, {1}… (indexes into `aggs`), or literal text when there are none. */
  | { kind: "stat"; label: string; expr: string; aggs: Agg[]; prefix: string; suffix: string }
  | { kind: "chart"; shape: "bar" | "line" | "area" | "pie" | "hbar"; label: string; agg: Agg }
  | { kind: "form"; title: string; entity?: string; fields: Field[]; submit?: string }
  | { kind: "button"; label: string; action: Action }
  /** An interactive part that is described here and programmed separately. */
  | { kind: "widget"; title: string; entities: string[]; text: string }
  | { kind: "steps" | "faq"; items: { title: string; text: string }[] }
  | { kind: "row" | "card" | "tabs" | "tab"; title: string; kids: Block[] };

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
  text: "text",
  string: "text",
  str: "text",
  time: "text",
  varchar: "text",
  long: "long",
  longtext: "long",
  textarea: "long",
  markdown: "long",
  multiline: "long",
  email: "email",
  url: "url",
  link: "url",
  phone: "phone",
  tel: "phone",
  number: "number",
  int: "number",
  integer: "number",
  float: "number",
  decimal: "number",
  num: "number",
  money: "money",
  currency: "money",
  usd: "money",
  eur: "money",
  percent: "percent",
  percentage: "percent",
  date: "date",
  datetime: "date",
  timestamp: "date",
  bool: "bool",
  boolean: "bool",
  checkbox: "bool",
  toggle: "bool",
  image: "image",
  photo: "image",
  avatar: "image",
};
/** Types that are also everyday nouns, so "joined date" keeps its full name. */
const NOUN_TYPES = new Set<FieldType>(["email", "phone", "date", "url", "image", "number"]);
const ID_NUMBER =
  /\b(insurance|account|serial|order|invoice|tracking|policy|licen[cs]e|room|passport|card|reference|case|ticket|registration|vat|tax|id|phone|flight|table|house|part|model|batch|contract)\s+(number|no\.?)$/i;
const QUALIFIER =
  /^(\d|[<>(≥≤$€£]|(unique|min|max|auto\w*|default|positive|negative|integer|whole|usd|eur|gbp|in|between|up to|from|not|must|nullable|indexed|primary|hidden|computed|today|now)\b)/i;

/** Used only when a field has no explicit type, so the model can leave the obvious ones out. */
function inferType(text: string): FieldType {
  const n = text.toLowerCase().trim();
  const last = n.split(/[\s_-]+/).pop()!;
  if (/e-?mail$/.test(n)) return "email";
  if (/(phone|mobile)( (number|no\.?))?$|^tel$/.test(n)) return "phone";
  if (ID_NUMBER.test(n)) return "text";
  if (/(url|website|link)$/.test(n)) return "url";
  if (/^(is|has) /.test(n) || /^(active|enabled|done|completed|archived|published)$/.test(n))
    return "bool";
  if (
    /(date|due|deadline|birthday|birth|datum)$|^date\b| (at|on)$/.test(n) ||
    /^(start|end|joined|created|updated|due)$/.test(n)
  )
    return "date";
  if (
    /^(price|amount|cost|costs|salary|revenue|budget|balance|total|fee|fees|preis|betrag|kosten)$/.test(
      last,
    )
  )
    return "money";
  if (/^(percent|percentage|progress)$/.test(last)) return "percent";
  if (
    /^(number|count|quantity|qty|stock|age|hours|minutes|duration|rating|score|capacity|points|calories|weight|anzahl)$/.test(
      last,
    )
  )
    return "number";
  if (
    /^(description|note|notes|bio|body|content|comment|comments|message|summary|address|instructions|beschreibung|notiz|notizen|bemerkung)$/.test(
      last,
    )
  )
    return "long";
  if (/^(image|photo|avatar|picture)$/.test(last)) return "image";
  return "text";
}

export const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** Words that differ only by a common English plural ending compare equal. */
const stem = (s: string) =>
  key(s)
    .replace(/people$/, "person")
    .replace(/children$/, "child")
    .replace(/ies?$/, "y")
    .replace(/(ss|sh|ch|x)es$/, "$1")
    .replace(/([^s])s$/, "$1");
export const same = (a: string, b: string) => stem(a) === stem(b);
const squash = (s: string) => s.toLowerCase().replace(/[\s_-]+/g, "");

export function label(s: string): string {
  const w = s
    .replace(/([a-z\d])([A-Z][a-z])/g, "$1 $2")
    .replace(/_/g, " ")
    .trim();
  return w.charAt(0).toUpperCase() + w.slice(1);
}
const unquote = (s: string) =>
  s
    .trim()
    .replace(/^(["'`])(.*)\1$/s, "$2")
    .trim();
const list = (s: string) =>
  s
    .replace(/^\s*[[(]|[\])]\s*$/g, "")
    .split(/[,|]/)
    .map(unquote)
    .filter(Boolean);
/** One line of comma separated values, quoted where they contain commas. */
export const cells = (s: string) =>
  [...s.matchAll(/(?:^|,) ?(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((c) =>
    (c[1]?.replace(/""/g, '"') ?? c[2] ?? "").trim(),
  );
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Text -> unique ASCII id. The same words always give the same id, so fields line up across entities. */
class Names {
  private ids = new Map<string, string>();
  private spelled = new Map<string, string>();
  id(text: string): string {
    const known = this.ids.get(squash(text));
    if (known) return known;
    const plain = text.replace(/ß/g, "ss").normalize("NFKD").replace(/\p{M}/gu, "");
    let id = plain
      .replace(/[^A-Za-z0-9]+(\S)?/g, (_, c?: string) => (c ?? "").toUpperCase())
      .replace(/[^A-Za-z0-9]/g, "")
      .replace(/^[A-Z]+(?![a-z])|^[A-Z]/, (c) => c.toLowerCase());
    // Lost letters, a leading digit, or a name the runtime treats specially.
    if (
      key(plain) !== id.toLowerCase() ||
      !/^[a-z]/.test(id) ||
      /^(id|length|constructor|prototype|toString|valueOf|hasOwnProperty)$/.test(id)
    )
      id = `x${this.ids.size + 1}`;
    while ([...this.ids.values()].some((v) => v.toLowerCase() === id.toLowerCase())) id += "x";
    this.ids.set(squash(text), id);
    if (!/^[A-Za-z][A-Za-z0-9]*$/.test(text) || id.toLowerCase() !== text.toLowerCase())
      this.spelled.set(text, id);
    return id;
  }
  /** The reverse of `bind`, for labels. */
  text(s: string): string {
    const back = new Map([...this.spelled].map(([text, id]) => [id, text]));
    return s.replace(/\w+/g, (w) => back.get(w) ?? w);
  }
  /** Replace every spelling that is not one plain word by its id. */
  bind(s: string): string {
    if (!this.spelled.size) return s;
    const alts = [...this.spelled.keys()].sort((a, b) => b.length - a.length);
    const re = new RegExp(
      `(?<![\\p{L}\\p{N}_])(?:${alts
        .map(
          (a) =>
            `(${a
              .split(/[\s_-]+/)
              .map(esc)
              .join("[\\s_-]*")
              .replace(/y$/i, "(?:y|ies)")})`,
        )
        .join("|")})(?:e?s)?(?![\\p{L}\\p{N}_])`,
      "giu",
    );
    return s.replace(
      re,
      (m: string, ...g: unknown[]) =>
        this.spelled.get(alts[g.slice(0, alts.length).findIndex((x) => x !== undefined)]!) ?? m,
    );
  }
}

const HEADER = /^#*\s*(app|data|page)\b\s*:?\s*(\S.*)$/i;
export function isHeader(text: string, indent: number): boolean {
  const m = HEADER.exec(text);
  if (!m || /[.!?]$/.test(text)) return false;
  // "page count: number" is a field and "Page speed matters to us" is prose; "  page Books" is a header.
  return indent === 0
    ? /^(#|[a-z])/.test(text) || text.split(/\s+/).length <= 5
    : /^(data|page)\s+[^:]+$/.test(text) && text.split(/\s+/).length <= 6;
}

function toTree(src: string): Line[] {
  const top: Line[] = [];
  const stack: Line[] = [];
  src.split(/\r?\n/).forEach((raw, i) => {
    // Models can loop on whitespace; collapsing it also keeps every later pattern linear.
    const text = raw.trim().replace(/\s+/g, " ").slice(0, 2000);
    if (!text || /^(```|commentary:)/.test(text) || /^(\/\/|---$)/.test(text)) return;
    const indent = raw.replace(/\t/g, "  ").search(/\S/);
    const line: Line = { n: i + 1, text, indent, kids: [] };
    const header = isHeader(text, indent);
    while (stack.length && (header || stack[stack.length - 1]!.indent >= indent)) stack.pop();
    (stack.length ? stack[stack.length - 1]!.kids : top).push(line);
    stack.push(line);
  });
  return top;
}

function parseField(src: string, names: Names): Field | null {
  let required = false;
  const s = src
    .replace(/^[-*•] /, "")
    .replace(/^field:? (?=\S)/i, "")
    .replace(/ ?\*(?= ?(:|->|=|$)| (?=\w+$))/, () => ((required = true), " "))
    .replace(/[,(]? ?\brequired\b ?\)?/gi, () => ((required = true), " "))
    .replace(/[,(]? ?\boptional\b ?\)?/gi, " ")
    .replace(/\?(?= |:|$)/, "")
    .replace(/ +/g, " ")
    .trim();
  let text: string;
  let spec: string;
  const split = /^([^:|>=]+?) ?(?:: ?(.*)|((?:->|=).*))$/.exec(s);
  if (split) [text, spec] = [split[1]!, split[2] ?? split[3]!];
  else {
    // Without a colon the last word may be a type, part of the name, or both ("support email", "due date").
    const tail = /^(.+) (long text|\S+)$/i.exec(s);
    const type = tail && TYPES[key(tail[2]!)];
    const doubled = tail && key(tail[1]!).endsWith(key(tail[2]!));
    if (
      tail &&
      type &&
      (doubled || !NOUN_TYPES.has(type) || /^(int|float|decimal|num$)/i.test(tail[2]!))
    )
      [text, spec] = [tail[1]!, tail[2]!];
    else if (/[,|]/.test(s))
      [, text, spec] = /^(\S+) ?(.*)$/.exec(s) as unknown as [string, string, string];
    else [text, spec] = [s, ""];
  }
  text = unquote(text);
  if (!key(text)) return null;
  const f: Field = { name: names.id(text), label: label(text), type: "text", required };
  spec = spec
    .replace(/ ?(?:=|\bdefault\b:?) ?([^,|]+)$/i, (_, d: string) => ((f.default = unquote(d)), ""))
    .replace(/^(enum|options?|one of)\b ?:? ?/i, "")
    .trim();
  // Kept as a candidate; resolve() accepts it only if every name in it is a numeric field.
  if (
    f.default &&
    /(\S [-+*/] \S)|\*|\w\/\w|^(count|sum|avg|min|max)\b.|^[^\s@]+\.[^\s@]+$/i.test(f.default)
  )
    f.formula = f.default;
  const ref = /^(?:->|ref\b|link to\b) ?:? ?(.+)$/i.exec(spec);
  if (ref) return { ...f, type: "ref", ref: unquote(ref[1]!.replace(/[,(].*$/, "")) };
  const opts = list(spec);
  const typed =
    TYPES[key(opts[0] ?? "")] ??
    TYPES[key(/^\S+/.exec(spec)?.[0] ?? "")] ??
    (/^long/i.test(spec) ? "long" : undefined);
  if (typed && (opts.length < 2 || opts.slice(1).every((o) => QUALIFIER.test(o))))
    return { ...f, type: typed === "number" && inferType(text) === "phone" ? "phone" : typed };
  if (opts.length > 1) return { ...f, type: "enum", options: [...new Set(opts)] };
  // One capitalised name may be another record type; resolve() turns it into a link or back into text.
  if (/^\p{Lu}[\p{L}\p{N} ]*$/u.test(spec)) return { ...f, type: "ref", ref: spec };
  return { ...f, type: spec ? "text" : inferType(text) };
}

const OPS: Record<string, Cond["op"]> = {
  "=": "==",
  "==": "==",
  is: "==",
  "is not": "!=",
  "!=": "!=",
  "<>": "!=",
  ">": ">",
  "<": "<",
  ">=": ">=",
  "<=": "<=",
  contains: "contains",
  in: "in",
  "not in": "not in",
  before: "<",
  after: ">",
};
const COND =
  /^\(?(\w[\w. ]*?(?: [-+*/] \w[\w. ]*?)*) ?(>=|<=|!=|<>|==?|>|<|\b(?:is not|is|contains|not in|in|before|after)\b) ?(.+?)\)?$/i;

function parseConds(s: string, warn: (m: string) => void): Cond[] {
  // Commas separate conditions, except inside a list of values.
  const text = s.replace(/\([^()]*,[^()]*\)|\[[^\]]*\]/g, (m) => m.replace(/,/g, "|"));
  return text.split(/, ?(?=\(?\w[\w. ]* ?(?:[=<>!]|is\b|in\b))/i).flatMap((part) => {
    // "status = a or b": what follows "or" may be just another value.
    const ors: string[] = [];
    for (const x of part.split(/ or | ?\|\| ?/i)) {
      if (ors.length && !COND.test(x)) ors[ors.length - 1] += ` or ${x}`;
      else ors.push(x);
    }
    const groups = ors.map((o) =>
      o.split(/ and | ?&& ?/i).flatMap((c) => parseCond(c.trim(), warn)),
    );
    if (groups.length < 2) return groups[0]!;
    const first = groups[0]![0];
    // "status = a or status = b" is a list of values.
    if (
      first &&
      groups.every(
        (g) =>
          g.length === 1 && g[0]!.field === first.field && (g[0]!.op === "==" || g[0]!.op === "in"),
      )
    )
      return [{ ...first, op: "in" as const, value: groups.flatMap((g) => g[0]!.value) }];
    return [{ field: "", op: "==" as const, value: "", any: groups }];
  });
}
function parseCond(c: string, warn: (m: string) => void): Cond[] {
  if (!c) return [];
  const m = COND.exec(c);
  const tail = (s: string) => (/ [-+*/] /.test(s) ? s : s.split(".").pop()!).trim();
  if (!m) {
    const day = /^(\w[\w. ]*?) ((?:today|tomorrow|yesterday|this (?:week|month|year))\b.*)$/i.exec(
      c,
    );
    if (day) return [{ field: tail(day[1]!), op: "==", value: day[2]! }];
    const flag = /^(not |!)?(\w[\w ]*)$/i.exec(c);
    if (flag) return [{ field: flag[2]!, op: "==", value: flag[1] ? "false" : "true" }];
    return (warn(`condition not understood: "${c}"`), []);
  }
  let op = OPS[m[2]!.toLowerCase()]!;
  const values = m[3]!.split(/ or /i);
  if (values.length > 1 && op === "==") op = "in";
  const of = /^(\w+) ?\./.exec(m[1]!)?.[1];
  return [
    {
      ...(of && { of }),
      field: tail(m[1]!),
      op,
      value:
        op === "in" || op === "not in"
          ? values.flatMap((v) => list(v.replace(/[()[\]]/g, "")))
          : unquote(m[3]!),
    },
  ];
}

// `where` runs until "by", or until arithmetic with another aggregate or a trailing number. "today - 7" belongs to it.
const AGG =
  /\b(count|sum|avg|average|mean|min|max)\b ?(?:of )?(\(?) ?([A-Za-z_]\w*)(?:(?: ?\. ?| (?=[A-Za-z_]))(?!(?:by|where|per|over|of|and|or)\b)(\w+))?((?: ?\)? ?where (?:today ?[-+] ?\d+|(?! by )(?! ?\)? ?[-+*/] ?(?:\(|\d+ ?%?$|(?:count|sum|avg|min|max)\b)).)+))?/gi;
function parseAggs(s: string, warn: (m: string) => void): { expr: string; aggs: Agg[] } {
  const aggs: Agg[] = [];
  s = s.replace(/\b(sum|avg|average|mean|min|max) (?:of )?(\w+) of (\w+)/gi, "$1 $3.$2");
  let expr = "";
  let at = 0;
  for (const m of s.matchAll(AGG)) {
    let end = m.index + m[0].length;
    let where = m[5] ?? "";
    // Close the bracket this aggregate opened, and no other.
    if (m[2] && !/^ ?\)/.test(where)) {
      const tail = /\) ?$/.exec(where);
      if (tail) where = where.slice(0, tail.index);
      else if (/^ ?\)/.test(s.slice(end))) end = s.indexOf(")", end) + 1;
    } else if (!m[2] && (where.match(/\)/g)?.length ?? 0) > (where.match(/\(/g)?.length ?? 0)) {
      const cut = where.lastIndexOf(")");
      end -= where.length - cut;
      where = where.slice(0, cut);
    }
    expr += s.slice(at, m.index) + `{${aggs.length}}`;
    at = end;
    aggs.push({
      fn: m[1]!.toLowerCase().replace(/average|mean/, "avg") as Agg["fn"],
      entity: m[3]!,
      field: m[4],
      where: parseConds(where.replace(/^ ?\)? ?where /i, ""), warn),
    });
  }
  return { expr: (expr + s.slice(at)).trim(), aggs };
}
/** Only numbers, {n}, + - * / and balanced brackets. */
function isArithmetic(s: string): boolean {
  let t = s.replace(/\{\d+\}|\d+(\.\d+)?/g, "N").replace(/ /g, "");
  for (let prev = ""; prev !== t;) [prev, t] = [t, t.replace(/\(N([-+*/]N)*\)/g, "N")];
  return /^N([-+*/]N)*$/.test(t);
}

/** null: a button every listing already has. */
function parseAction(src: string, names: Names, warn: (m: string) => void): RowAction | null {
  const a = /^(.+?) ?(?::|->|=>) ?(?:set )?(.+?)(?: where (.+))?$/i.exec(src);
  const sets =
    a && /=/.test(a[2]!) ? parseConds(names.bind(a[2]!), warn).filter((c) => c.op === "==") : [];
  if (a && sets.length)
    return { label: unquote(a[1]!), sets, where: a[3] ? parseConds(names.bind(a[3]), warn) : [] };
  if (!BUILT_IN.test(unquote((a?.[1] ?? src).split(" ")[0]!)))
    warn(`row action needs "action Label: field = value"`);
  return null;
}

const LISTING = /^(table|cards|list|grid|board|kanban|details?)$/;
const KEYWORD =
  /^(text|heading|note|info|warning|success|error|stat|kpi|metric|chart|table|cards|list|grid|board|kanban|details?|form|button|widget|steps|faq|row|columns|card|section|tabs|tab|divider)\b(?![.!?]|['’])/i;
const CLAUSE = "(?:where|sort(?:ed)?|order(?:ed)? by|limit|by|read-?only)";
/** Every listing, dialog and form already has these. */
const BUILT_IN =
  /^(save|submit|cancel|delete|remove|edit|update|apply|reset|clear|search|filter|add|new|create|view|open|close|back)( (changes|filters?|all|details|form|now))?$/i;

class PageParser {
  private stats = new Map<string, string>();
  constructor(
    private app: App,
    private names: Names,
  ) {}
  private entity(n: string) {
    return this.app.entities.find((e) => same(e.name, n) || same(e.label, n));
  }

  blocks(lines: Line[]): Block[] {
    const out: Block[] = [];
    const text = (t: string) => {
      const last = out[out.length - 1];
      // Consecutive markdown lines are one paragraph or list.
      if (last?.kind === "text") last.text += "\n" + t;
      else out.push({ kind: "text", text: t });
    };
    const inner = (l: Line, bullet: boolean) => {
      for (const b of this.blocks(l.kids)) {
        if (b.kind === "text") b.text.split("\n").forEach((t) => text(bullet ? `  ${t}` : t));
        else out.push(b);
      }
    };
    lines = lines.filter((l, i) => {
      // "faq" whose list lost its indentation.
      let head = i;
      while (/^([-*•]|\d+[.)]|[qa]:) ?/i.test(lines[head]!.text) && head > 0) head--;
      if (head === i || !/^(faq|steps)$/i.test(lines[head]!.text)) return true;
      lines[head]!.kids.push(l);
      return false;
    });
    for (const l of lines) {
      const src = l.text.replace(/^(bullet|item|feature)s?:? (?=\S)/i, "- ");
      const line = src.replace(
        /^[-*•] (?=(stat|chart|table|cards|board|detail|form|button|tab)\b)/,
        "",
      );
      const above = out[out.length - 1];
      // A row action written beside its table instead of below it.
      if (
        above &&
        "actions" in above &&
        /^(action:? .+=|button .+(:|->) ?\w[\w ]* = )/i.test(line)
      ) {
        const action = parseAction(
          line.replace(/^(action|button):? /i, ""),
          this.names,
          (message) => this.app.warnings.push({ line: l.n, message }),
        );
        if (action) above.actions.push(action);
        continue;
      }
      const kw = KEYWORD.exec(line)?.[1]!.toLowerCase();
      // Keywords are lower case; a capitalised one without structure starts a sentence.
      const prose = /^[A-Z][a-z]/.test(line) && !l.kids.length && !/[:=]|->/.test(line);
      const made =
        kw && !prose
          ? this.block(
              kw,
              line
                .slice(kw.length)
                .replace(/^ ?: ?/, "")
                .trim(),
              l,
            )
          : null;
      if (!made) {
        text(src);
        inner(l, /^([-*•]|\d+[.)]) /.test(src));
      } else
        for (const b of made) {
          const last = out[out.length - 1];
          if (b.kind === "text") b.text.split("\n").forEach(text);
          // Loose `tab` lines join their neighbours.
          else if (b.kind === "tabs" && last?.kind === "tabs" && kw === "tab")
            last.kids.push(...b.kids);
          else out.push(b);
        }
    }
    return out;
  }

  /** null means: not this block after all, keep the line as text. */
  private block(kw: string, rest: string, l: Line): Block[] | null {
    const warn = (message: string) => void this.app.warnings.push({ line: l.n, message });
    const bind = (s: string) => this.names.bind(s);
    const kids = () => this.blocks(l.kids);
    if (LISTING.test(kw)) return this.listing(kw, bind(rest), l, warn);
    switch (kw) {
      case "text":
      case "heading":
        return [{ kind: "text", text: (kw === "heading" ? "## " : "") + unquote(rest) }, ...kids()];
      case "note":
      case "info":
      case "warning":
      case "success":
      case "error": {
        const v = /^(info|warning|success|error)\b:? ?/i.exec(rest);
        const body = [rest.slice(v?.[0].length ?? 0), ...l.kids.map((k) => k.text)]
          .join(" ")
          .trim();
        const at = body.indexOf(": ");
        return [
          {
            kind: "note",
            variant: (v?.[1]?.toLowerCase() ?? (kw === "note" ? "info" : kw)) as "info",
            title: at < 0 ? "" : unquote(body.slice(0, at)),
            text: unquote(at < 0 ? body : body.slice(at + 2)),
          },
        ];
      }
      case "stat":
      case "kpi":
      case "metric": {
        const bare =
          /^(count|sum|avg|average|mean|min|max)\b[ (]/i.test(rest) &&
          !/^[^=:]*[=:] ?\(?(count|sum|avg|average|mean|min|max)\b/i.test(rest);
        const eq = bare ? null : /^(.*?) ?[=:] ?(.+)$/.exec(rest);
        if (!eq && !bare && !l.kids.length) return null;
        const src = bind(eq ? eq[2]! : bare ? rest : "");
        const by = / by (\w+(?:\.\w+)?)(?=$| where )/i.exec(src);
        let { expr, aggs } = parseAggs(src.replace(by?.[0] ?? "\0", ""), warn);
        // "Profit / Total sales": stats may use earlier stats by their label.
        const uses = [...this.stats]
          .filter(([k]) => squash(expr).includes(squash(k)))
          .sort((a, b) => b[0].length - a[0].length);
        if (uses.length) {
          let full = eq![2]!;
          for (const [k, v] of uses)
            if (full.length < 1000)
              full = full.replace(
                new RegExp(
                  `(?<![\\p{L}.])${k.replace(/[^\p{L}\p{N} ]/gu, "\\$&")}(?![\\p{L}.])`,
                  "giu",
                ),
                () => `(${v})`,
              );
          ({ expr, aggs } = parseAggs(bind(full), warn));
          if (aggs.length) this.stats.set(unquote(eq![1]!), full);
        } else if (eq && aggs.length) this.stats.set(unquote(eq[1]!), eq[2]!);
        const title = unquote(eq?.[1] ?? "") || this.aggLabel(aggs[0], bare ? "" : rest);
        // One number per group is a chart, whatever the model called it.
        if (by && aggs[0])
          return [{ kind: "chart", shape: "bar", label: title, agg: { ...aggs[0], by: by[1]! } }];
        if (!aggs.length) {
          const value = unquote(eq?.[2] ?? "");
          if (l.kids.length || value.length > 24)
            return [
              {
                kind: "card",
                title,
                kids: [...(value ? [{ kind: "text" as const, text: value }] : []), ...kids()],
              },
            ];
          return [{ kind: "stat", label: title, expr: value, aggs, prefix: "", suffix: "" }];
        }
        const m = /^([$€£]? ?)(.*?)( ?[%€$£]| [a-z]+)?$/i.exec(expr)!;
        if (!isArithmetic(m[2]!))
          warn(`"${rest}" is more than arithmetic; showing its first number`);
        return [
          {
            kind: "stat",
            label: title,
            expr: isArithmetic(m[2]!) ? m[2]! : "{0}",
            aggs,
            prefix: m[1]!.trim(),
            suffix:
              m[3] ??
              (/%|percent|\b(rate|margin|share|ratio)\b/i.test(title) && /100/.test(expr)
                ? "%"
                : ""),
          },
        ];
      }
      case "chart": {
        const shape = /^(bar|line|area|pie|donut|hbar|column)\b(?: chart)? ?:? ?/i.exec(rest);
        const body = rest.slice(shape?.[0].length ?? 0);
        const eq = /^([^=]*?) ?[:=] ?((?:count|sum|avg|average|mean|min|max)\b.*)$/i.exec(body);
        // "Weight over time = Body.weight by date" shows the values themselves.
        const plain = eq ? null : /^(.*?) ?= ?(\w[\w ]*\.\w.* by .+)$/.exec(body);
        const src = bind(eq ? eq[2]! : plain ? `avg ${plain[2]!}` : body);
        const by = / (?:by|per|over) (\w+(?:\.\w+)?)/i.exec(src);
        const agg = parseAggs(src.replace(by?.[0] ?? "\0", ""), warn).aggs[0];
        if (!agg)
          return rest && !l.kids.length && !/ by /i.test(rest)
            ? null
            : (warn(`chart needs "count X by field" or "sum X.field by field"`), []);
        if (by) agg.by = by[1];
        const s = shape?.[1]!.toLowerCase() ?? "bar";
        return [
          {
            kind: "chart",
            shape: (s === "donut" ? "pie" : s === "column" ? "bar" : s) as "bar",
            label: unquote((eq ?? plain)?.[1] ?? "") || this.aggLabel(agg, body),
            agg,
          },
        ];
      }
      case "form": {
        if (!l.kids.length && !this.entity(rest.replace(/^\w+ /, "")) && !this.entity(rest))
          return null;
        const submit = l.kids
          .map((k) => /^(?:button|submit)\b:? ?(.+?)(?: ?->.*)?$/i.exec(k.text)?.[1])
          .find(Boolean);
        const fields = l.kids
          .filter((k) => !/^(button|submit|text|note)\b/i.test(k.text))
          .flatMap((k) => parseField(k.text, this.names) ?? []);
        return [
          {
            kind: "form",
            title: unquote(rest) || "Form",
            fields,
            ...(submit && { submit: unquote(submit) }),
          },
        ];
      }
      case "button": {
        const [lab, ...to] = rest.split(/ ?(?:->|=>) ?/);
        const t = unquote(to.join(" ").replace(/^(go to|goto|page) /i, ""));
        if (!lab) return [];
        // "button Mark paid -> Invoice.status = paid": belongs to each invoice.
        const own = this.entity(/^(\w+) ?\. ?\w+ ?= /.exec(bind(t))?.[1] ?? "");
        const action = own && parseAction(rest, this.names, warn);
        if (action) {
          if (!own.actions.some((x) => same(x.label, action.label))) own.actions.push(action);
          return [];
        }
        // "button Return -> Loans" beside the rows that already have a Return button.
        if (this.app.entities.some((e) => e.actions.some((x) => same(x.label, unquote(lab)))))
          return [];
        const add = /^(?:new|add|create) (.+)/i.exec(t);
        return [
          {
            kind: "button",
            label: unquote(lab),
            action: add
              ? { kind: "new", target: bind(add[1]!) }
              : /^(https?:|mailto:)/i.test(t)
                ? { kind: "url", target: t }
                : { kind: t ? "page" : "none", target: t },
          },
        ];
      }
      case "widget": {
        const [head, ...tail] = rest.split(/ ?: ?/);
        const of = /^(.*?) (?:of|for|with) (.+)$/i.exec(head!);
        const named = (of?.[2] ?? "").split(/ ?(?:,|&|\band\b) ?/).map((x) => this.entity(x));
        const bound = !!of && named.every(Boolean);
        const lines = (ls: Line[]): string[] => ls.flatMap((k) => [k.text, ...lines(k.kids)]);
        const text = [tail.join(": "), ...lines(l.kids)].filter(Boolean).join("\n");
        const title = unquote(bound ? of[1]! : head!);
        if (!title) return null;
        const words = ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ")} `;
        return [
          {
            kind: "widget",
            title,
            // Not named: the record types its description mentions.
            entities: (bound
              ? named.map((e) => e!)
              : this.app.entities.filter((e) =>
                  words.includes(` ${e.label.toLowerCase().replace(/s$/, "")}`),
                )
            ).map((e) => e.name),
            text,
          },
        ];
      }
      case "steps":
      case "faq": {
        const items: { title: string; text: string }[] = [];
        for (const k of l.kids) {
          const item = k.text.replace(/^([-*•]|\d+[.)]) /, "");
          const answer = /^a: ?(.*)$/i.exec(item);
          if (answer && items.length) {
            items[items.length - 1]!.text = unquote(answer[1]!);
            continue;
          }
          const t = item.replace(/^q: ?/i, "");
          const ask = kw === "faq" ? /\?["'*]* ?:? ?/.exec(t) : null;
          const at = ask ?? / ?(:| [—–-]) |:$/.exec(t);
          const title = at ? t.slice(0, at.index) + (ask ? "?" : "") : t;
          items.push({
            title: unquote(title.replace(/\*\*/g, "")),
            text: unquote(
              [
                at ? t.slice(at.index + at[0].length) : "",
                ...k.kids.map((c) => c.text.replace(/^(a: ?|- )/i, "")),
              ].join(" "),
            ),
          });
        }
        if (!items.length) return null;
        return [
          ...(rest ? [{ kind: "text" as const, text: `## ${unquote(rest)}` }] : []),
          { kind: kw, items },
        ];
      }
      case "row":
      case "columns":
        return l.kids.length
          ? [
              ...(rest ? [{ kind: "text" as const, text: `## ${unquote(rest)}` }] : []),
              { kind: "row", title: "", kids: kids() },
            ]
          : null;
      case "tabs":
        return l.kids.length
          ? [
              {
                kind: "tabs",
                title: "",
                kids: this.blocks(
                  l.kids.map((k) => (/^tab\b/i.test(k.text) ? k : { ...k, text: `tab ${k.text}` })),
                ).flatMap((k) => (k.kind === "tabs" ? k.kids : [])),
              },
            ]
          : null;
      case "tab":
        return [
          { kind: "tabs", title: "", kids: [{ kind: "tab", title: unquote(rest), kids: kids() }] },
        ];
      case "card":
      case "section":
        return [{ kind: "card", title: unquote(rest), kids: kids() }];
      case "divider":
        return [{ kind: "text", text: "---" }];
    }
    return null;
  }

  private aggLabel(a: Agg | undefined, fallback: string): string {
    if (!a) return label(unquote(fallback));
    const of = this.entity(a.entity)?.label ?? label(a.entity);
    const field = a.field ? ` ${a.field.toLowerCase()}` : "";
    const cond = a.where.map((c) => [c.value].flat().join("/")).join(", ");
    return `${{ count: "", sum: "Total ", avg: "Average ", min: "Lowest ", max: "Highest " }[a.fn]}${of}${field}${cond ? ` (${cond})` : ""}`;
  }

  private listing(kw: string, rest: string, l: Line, warn: (m: string) => void): Block[] | null {
    const parts = [rest];
    const actions: RowAction[] = [];
    const prose: Line[] = [];
    const own = this.entity(/^\w+/.exec(rest)?.[0] ?? "");
    for (const k of l.kids) {
      // Copy written under a listing, or a second listing that only names the columns.
      if (/^(#|[-*•] .*[a-z] [a-z])/.test(k.text) || k.kids.length) {
        prose.push(k);
        continue;
      }
      let t = this.names.bind(k.text.replace(/^[-*•] /, ""));
      const block =
        /^(table|cards?|list|board|detail|stat|chart|note|form|tabs|row|faq|steps) (\w+)/.exec(t);
      if (block && /^(table|cards?|list)$/.test(block[1]!) && this.entity(block[2]!) === own)
        t = t.replace(/^.+?(: ?|$)/, "");
      else if (block) {
        prose.push(k);
        continue;
      }
      const act = /^(?:action|button) (.+)$/i.exec(k.text.replace(/^[-*•] /, ""));
      if (!act) {
        parts.push(
          new RegExp(`^${CLAUSE}\\b`, "i").test(t)
            ? t
            : `: ${t.replace(/^(fields|columns|show) ?:? ?/i, "")}`,
        );
        continue;
      }
      // "action Return" repeats one declared with the data.
      if (own?.actions.some((a) => same(a.label, unquote(act[1]!)))) continue;
      const action = parseAction(act[1]!, this.names, warn);
      if (action) actions.push(action);
    }
    const all = parts.join(" ");
    const cut = new RegExp(` ${CLAUSE}\\b(?! ?(?:,|$))|$`, "i").exec(` ${all}`)!.index;
    const head = all.slice(0, Math.max(0, cut));
    const [, ent = "", sep = "", cols = ""] = /^(\w+) ?([:(]?) ?(.*)$/.exec(head.trim()) ?? [];
    if (!this.entity(ent)) {
      // Only an explicit column list declares a record type; anything else is a sentence or a container.
      if (ent && sep === ":" && cols.includes(",") && !l.kids.some((k) => KEYWORD.test(k.text))) {
        warn(`"${ent}" was not declared; created from its columns`);
        this.app.entities.push({
          name: ent,
          label: label(ent),
          rows: [],
          actions: [],
          fields: list(cols).map((c) => ({
            name: this.names.id(c),
            label: label(c),
            type: inferType(c),
            required: false,
          })),
        });
      } else if (/^(list|grid|cards)$/.test(kw) && l.kids.length)
        return [
          ...(rest ? [{ kind: "text" as const, text: `## ${unquote(rest)}` }] : []),
          ...(l.kids.some((k) => /^card\b/i.test(k.text))
            ? [{ kind: "row" as const, title: "", kids: this.blocks(l.kids) }]
            : this.blocks(l.kids)),
        ];
      else
        return /^\w+$/.test(rest) || l.kids.length
          ? (warn(`unknown data "${ent || rest}"`), [])
          : null;
    }
    const clauses = all.slice(Math.max(0, cut));
    const take = (word: string) =>
      new RegExp(`(?:^| )${word} (.+?)(?= ${CLAUSE}\\b(?! ?,)| ?:|$)`, "i")
        .exec(clauses)?.[1]
        ?.trim();
    const sort = /^(-?)(\w+)(?: (desc|asc))?/i.exec(
      take("(?:sort(?:ed)?(?: by)?|order(?:ed)? by)") ?? "",
    );
    const where = take("where");
    // Columns may also follow the clauses, on their own line.
    const late = / ?: (.+)$/.exec(clauses)?.[1] ?? "";
    const names = [cols, late]
      .flatMap((c) => (/[,|]| [-+*/] /.test(c) ? list(c) : c.split(/[ :]+/)))
      .map((c) => c.replace(/^:? ?/, "").replace(/\)$/, ""))
      .filter(Boolean);
    return [
      {
        kind: (kw === "list" || kw === "grid"
          ? "cards"
          : kw === "kanban"
            ? "board"
            : kw === "details"
              ? "detail"
              : kw) as Listing["kind"],
        entity: this.entity(ent)!.name,
        fields: names,
        by: take("(?<!sort(?:ed)? |order(?:ed)? )by"),
        where: where ? parseConds(where, warn) : [],
        sort: sort
          ? { field: sort[2]!, desc: !!sort[1] || /desc/i.test(sort[3] ?? "") }
          : undefined,
        limit: Number(/ ?\blimit (\d+)/i.exec(clauses)?.[1]) || undefined,
        readonly: /\bread-?only\b/i.test(clauses),
        actions,
      },
      ...this.blocks(prose),
    ];
  }
}

export function parse(src: string): App {
  const app: App = { title: "App", entities: [], pages: [], warnings: [] };
  const names = new Names();
  const pages: { name: string; lines: Line[] }[] = [];
  const data: { title: string; lines: Line[]; n: number }[] = [];
  let last:
    { name: string; lines: Line[] } | { title: string; lines: Line[]; n: number } | undefined;
  for (const l of toTree(src)) {
    const m = isHeader(l.text, l.indent) ? HEADER.exec(l.text) : null;
    const name = unquote((m?.[2] ?? "").replace(/:$/, ""));
    const kw = m?.[1]!.toLowerCase();
    // A repeated section replaces the earlier one: that is the merge for edits and parallel output.
    const put = <T>(arr: T[], item: T, at: number) => (at < 0 ? arr.push(item) : (arr[at] = item));
    if (kw === "app") {
      app.title = name;
      if (l.kids.length) app.warnings.push({ line: l.n, message: "lines under app are ignored" });
    } else if (kw === "data") {
      const [title, inline] = name.split(/ ?[:(] ?/, 2) as [string, string?];
      const fields = inline
        ? inline
            .replace(/\)$/, "")
            .split(/ ?, ?/)
            .map((text) => ({ n: l.n, text, indent: 0, kids: [] }))
        : [];
      last = { title, lines: [...fields, ...l.kids], n: l.n };
      put(
        data,
        last,
        data.findIndex((d) => same(d.title, title)),
      );
    } else if (kw === "page") {
      last = { name, lines: l.kids };
      put(
        pages,
        last,
        pages.findIndex((p) => squash(p.name) === squash(name)),
      );
      // Lines that lost their indentation belong to the section above them, or to a home page.
    } else if (last && ("name" in last || !(/^#/.test(l.text) || KEYWORD.test(l.text))))
      last.lines.push(l);
    else pages.push((last = { name: "Home", lines: [l] }));
  }
  // Actions name fields, so they wait until every field is known.
  const deferred: (() => void)[] = [];
  for (const d of data) {
    const id = names.id(d.title);
    const e: Entity = {
      name: id.charAt(0).toUpperCase() + id.slice(1),
      label: label(d.title),
      fields: [],
      rows: [],
      actions: [],
    };
    for (const l of d.lines) {
      const row = /^rows?\b:? ?(.*,.*)$/i.exec(l.text);
      const action = /^(?:[-*•] )?action:? (.+)$/i.exec(l.text);
      if (action)
        deferred.push(() =>
          e.actions.push(
            ...[
              parseAction(action[1]!, names, (message) =>
                app.warnings.push({ line: l.n, message }),
              ) ?? [],
            ].flat(),
          ),
        );
      else if (row) e.rows.push(cells(row[1]!));
      else {
        const f = parseField(l.text, names);
        if (f && key(f.label) !== "id" && !e.fields.some((x) => x.name === f.name))
          e.fields.push(f);
      }
    }
    app.entities.push(e);
  }
  deferred.forEach((run) => run());
  const parser = new PageParser(app, names);
  app.pages = pages.map((p) => ({ name: p.name, blocks: parser.blocks(p.lines) }));
  resolve(app, names);
  return app;
}

/** Bind every name to a declared entity or field; drop and report what cannot be bound. */
function resolve(app: App, names: Names) {
  const warn = (message: string) => void app.warnings.push({ line: 0, message });
  const entity = (n: string) => app.entities.find((e) => same(e.name, n) || same(e.label, n));
  const field = (e: Entity, n: string) => {
    const by = (test: (f: Field) => boolean) => e.fields.find(test);
    const near = e.fields.filter((f) =>
      [key(f.label), key(f.name)].some(
        (k) => k.startsWith(key(n)) || key(n).startsWith(k) || k.endsWith(key(n)),
      ),
    );
    return (
      by((f) => same(f.name, n) || same(f.label, n)) ??
      by((f) => !!f.ref && same(f.ref, n)) ??
      // "phone" for "phone number": accepted when only one field fits.
      (near.length === 1 && key(n).length > 2 && !/ [-+*/] /.test(n) ? near[0] : undefined)
    );
  };
  const numeric = (f?: Field) => !!f && ["number", "money", "percent"].includes(f.type);
  const value = (f: Field, v: string): string =>
    f.options?.find((o) => key(o) === key(v)) ??
    (f.type === "bool"
      ? /^(true|yes|on|1|checked)$/i.test(v)
        ? "true"
        : "false"
      : numeric(f) && /\d/.test(v) && !/[a-z]/i.test(v)
        ? v.replace(/[^\d.\-]/g, "")
        : v);

  const link = (f: Field, where: string) => {
    if (f.type !== "ref") return;
    const t = entity(f.ref!);
    if (t) f.ref = t.name;
    else {
      warn(`${where}.${f.label} links to unknown data "${f.ref}"; using text`);
      f.type = "text";
      delete f.ref;
    }
  };
  for (const e of app.entities) for (const f of e.fields) link(f, e.label);
  /** "price * quantity", "product.price", "due date - today", "last check + interval months". */
  const formula = (
    e: Entity,
    src: string,
    self?: Field,
  ): Pick<Field, "formula" | "type" | "options"> | null => {
    // "sum Line.total" on the record its lines link to; written as the path sum.Line.total.
    const bound = names
      .bind(src)
      .replace(
        /\b(count|sum|avg|min|max) ?\(? ?(?:of )?([A-Za-z]\w*)(?: ?[. ] ?([A-Za-z]\w*))? ?\)?/gi,
        (all, fn: string, child: string, of?: string) => {
          const c = entity(child);
          const f = c && of ? field(c, of) : undefined;
          return c?.fields.some((x) => x.ref && same(x.ref, e.name)) && (f || /count/i.test(fn))
            ? [fn.toLowerCase(), c.name, ...(f ? [f.name] : [])].join(".")
            : all;
        },
      );
    // After an operator ("start + days") the word is a field, not the unit.
    const unit = /^(.*[\p{L}\p{N}_)]) (day|week|month|year)s?$/iu.exec(bound);
    const used: Field[] = [];
    let ok = true;
    const text = (unit?.[1] ?? bound)
      .replace(/[\p{L}_][\p{L}\p{N}_]*(?: ?\. ?[\p{L}\p{N}_]+){0,2}/gu, (path) => {
        if (/^today$/i.test(path))
          return (used.push({ name: "today", label: "", type: "date", required: false }), "today");
        const [a, b, c] = path.split(/ ?\. ?/) as [string, string?, string?];
        if (b && /^(count|sum|avg|min|max)$/.test(a) && entity(b))
          return (
            used.push({
              name: a,
              label: "",
              required: false,
              type:
                (a !== "count" && entity(b!)!.fields.find((f) => f.name === c)?.type) || "number",
            }),
            path
          );
        const x = field(e, a);
        const y = b && x?.ref ? field(entity(x.ref)!, b) : undefined;
        if (!x || x === self || (b && !y)) return ((ok = false), path);
        used.push(y ?? x);
        return y ? `${x.name}.${y.name}` : x.name;
      })
      .trim();
    if (!ok || !used.length || !/^[\w\s.+\-*/()]+$/.test(text)) return null;
    if (/^[\w.]+$/.test(text))
      return {
        formula: text,
        type: used[0]!.type === "ref" ? "text" : used[0]!.type,
        options: used[0]!.options,
      };
    if (
      used.some(
        (f) => f.options || !["text", "date", "number", "money", "percent"].includes(f.type),
      )
    )
      return null;
    // Arithmetic on a field that has no type yet settles its type.
    for (const f of used) if (f.type === "text") f.type = "number";
    const shift =
      used[0]!.type === "date" &&
      used.slice(1).every((f) => f.type !== "date") &&
      /^(\S+) ?([-+]) ?(\S+)$/.exec(text);
    if (shift)
      return {
        formula: `${shift[1]} ${shift[2]} ${shift[3]} ${(unit?.[2] ?? /day|week|month|year/i.exec(shift[3]!)?.[0] ?? "day").toLowerCase()}`,
        type: "date",
      };
    return { formula: text, type: used.some((f) => f.type === "money") ? "money" : "number" };
  };
  /** A column or condition that is not a field of `e` but can be worked out from its fields and links. */
  const derive = (e: Entity, src: string): Field | undefined => {
    const known = e.fields.find((f) => f.derived && f.label === label(src));
    if (known) return known;
    const via = e.fields.filter((f) => f.ref && field(entity(f.ref)!, src));
    const res = formula(e, via.length === 1 ? `${via[0]!.name}.${src}` : src);
    if (!res) return undefined;
    const f: Field = {
      name: names.id(`${e.name} ${src}`),
      label: label(names.text(src)),
      required: false,
      derived: true,
      ...res,
    };
    e.fields.push(f);
    return f;
  };
  for (const e of app.entities)
    for (const f of e.fields) {
      if (f.formula) {
        const res = formula(e, f.formula, f);
        delete f.formula;
        if (res) {
          Object.assign(f, res, numeric(f) && { type: f.type }, { required: false });
          delete f.default;
        }
      }
      if (f.default !== undefined) f.default = value(f, f.default);
      if (f.type === "enum" && f.default && !f.options!.includes(f.default)) delete f.default;
    }

  const conds = (e: Entity, cs: Cond[]): Cond[] =>
    cs.flatMap((c) => {
      if (c.any) {
        const any = c.any.map((g) => conds(e, g)).filter((g) => g.length);
        return any.length ? [{ ...c, any }] : [];
      }
      const f = field(e, c.field) ?? derive(e, c.field);
      // "where company = Company" on a detail page: that scoping is automatic.
      if (typeof c.value === "string" && (!f || f.type === "ref") && entity(c.value.split(".")[0]!))
        return [];
      if (
        typeof c.value === "string" &&
        /^(the )?(current|this|selected|opened)( (?!user)\w+)?$/i.test(c.value) &&
        (!f || f.type === "ref")
      )
        return [];
      if (!f) return (warn(`${e.label} has no field "${c.field}"`), []);
      if (/^(the )?(current|logged.in) user$|^me$/i.test(String(c.value)))
        warn(
          `"${String(c.value)}" needs sign-in, which the host app must add; nothing matches until then`,
        );
      // "table = empty", "due date is not null"
      if (
        /^(empty|none|null|blank|missing|unset|nothing|not set)$/i.test(String(c.value)) &&
        f.type !== "bool" &&
        !f.options?.some((o) => key(o) === key(String(c.value)))
      )
        return [{ field: f.name, op: c.op, value: "" }];
      if (
        f.type === "date" &&
        [c.value]
          .flat()
          .some((v) => !/^(\d{4}|(today|now|tomorrow|yesterday|this (week|month|year))\b)/i.test(v))
      )
        return (warn(`date not understood: "${String(c.value)}"`), []);
      return [
        {
          field: f.name,
          op: c.op,
          value: Array.isArray(c.value) ? c.value.map((v) => value(f, v)) : value(f, c.value),
        },
      ];
    });
  const actions = (e: Entity, as: RowAction[]) =>
    as
      .map((a) => ({ ...a, sets: conds(e, a.sets), where: conds(e, a.where) }))
      .filter((a) => a.sets.length);
  for (const e of app.entities) e.actions = actions(e, e.actions);
  const bindAgg = (a: Agg): boolean => {
    let e = entity(a.entity);
    if (!e) {
      // "sum value" with no record type: accepted if exactly one has that field.
      const own = app.entities.filter((x) => field(x, a.entity));
      if (own.length === 1) [e, a.field] = [own[0]!, a.entity];
    }
    if (!e) return (warn(`unknown data "${a.entity}"`), false);
    // "count Car where Job.status = ready" counts jobs.
    // So does "count Car where status = ready", if only a linked record type has that choice.
    const near = (c: Cond) => {
      const hits = app.entities.filter(
        (x) =>
          (x.fields.some((f) => f.ref === e!.name) || e!.fields.some((f) => f.ref === x.name)) &&
          [c.value].flat().every((v) => field(x, c.field)?.options?.some((o) => key(o) === key(v))),
      );
      return hits.length === 1 ? hits[0] : undefined;
    };
    const other = a.where
      .filter((c) => !c.any && !field(e!, c.field))
      .map((c) => (c.of && entity(c.of)) || near(c))
      .find(Boolean);
    if (a.fn === "count" && other) e = other;
    a.entity = e.name;
    a.where = conds(e, a.where);
    for (const k of ["field", "by"] as const) {
      if (!a[k]) continue;
      const f =
        (a[k]!.includes(".") ? derive(e, a[k]!) : undefined) ??
        field(e, a[k]!.replace(/^.*\./, "")) ??
        (k === "by" && /^(month|week|day|year|date|time)$/i.test(a[k]!)
          ? e.fields.find((x) => x.type === "date")
          : undefined);
      if (!f) warn(`${e.label} has no field "${a[k]}"`);
      // Adding up a field that has no type yet settles its type.
      else if (k === "field" && f.type === "text" && a.fn !== "count") f.type = "number";
      else if (k === "field" && a.fn !== "count" && f.type !== "date" && !numeric(f)) {
        warn(`cannot take the ${a.fn} of ${e.label}.${f.label}; counting instead`);
        a.fn = "count";
      }
      a[k] = f?.name;
    }
    if (a.fn !== "count" && !a.field) a.fn = "count";
    return true;
  };

  const walk = (blocks: Block[]): Block[] => blocks.flatMap((b) => one(b) ?? []);
  const one = (b: Block): Block | null => {
    switch (b.kind) {
      case "row":
      case "card":
      case "tabs":
      case "tab":
        b.kids = walk(b.kids);
        return b.kids.length || b.title ? b : null;
      case "stat":
        return b.aggs.every(bindAgg) ? b : null;
      case "chart": {
        if (!bindAgg(b.agg)) return null;
        const fs = entity(b.agg.entity)!.fields;
        b.agg.by ??= (
          fs.find((f) => f.type === "enum") ??
          fs.find((f) => f.type === "date") ??
          fs[0]
        )?.name;
        return b.agg.by ? b : null;
      }
      case "form": {
        const e =
          entity(b.title) ??
          entity(
            b.title
              .replace(
                /^(new|add|create|edit|update|set|book|log|record|register|submit) (?:an? )?/i,
                "",
              )
              .replace(/ form$/i, ""),
          );
        const known = e ? b.fields.map((f) => field(e, f.label)) : [];
        if (e && known.filter(Boolean).length * 2 >= b.fields.length) {
          b.entity = e.name;
          b.fields
            .filter((_, i) => !known[i])
            .forEach((f) => warn(`${e.label} has no field "${f.label}"`));
          // Listed fields, plus required ones the form would otherwise fail on.
          b.fields = e.fields.filter(
            (f) =>
              !f.formula && (!b.fields.length || known.includes(f) || (f.required && !f.default)),
          );
        } else b.fields.forEach((f) => (link(f, b.title), delete f.formula));
        return b.fields.length ? b : (warn(`form "${b.title}" has no fields`), null);
      }
      case "button": {
        const page = (n: string) => app.pages.find((p) => same(p.name, n));
        const { kind, target } = b.action;
        const e = kind === "url" || kind === "none" ? undefined : entity(target);
        const p = page(kind === "none" ? b.label : target);
        if (kind === "page" && p) b.action.target = p.name;
        else if (e) b.action = { kind: "new", target: e.name };
        else if (kind === "none" && p) b.action = { kind: "page", target: p.name };
        else if (
          kind === "none" &&
          (BUILT_IN.test(b.label) ||
            (/^(new|add|create|edit|delete|save) /i.test(b.label) &&
              entity(b.label.replace(/^\w+ (an? )?/, ""))))
        )
          return null;
        else if (kind !== "url" && kind !== "none") {
          warn(`button "${b.label}" points to unknown "${target}"`);
          b.action = { kind: "none", target: "" };
        }
        return b;
      }
      case "table":
      case "cards":
      case "board":
      case "detail": {
        const e = entity(b.entity)!;
        b.fields = [
          ...new Set(
            b.fields.flatMap((n) => {
              const f =
                (/ [-+*/] |\./.test(n) ? derive(e, n) : undefined) ??
                field(e, n.replace(/^.*\./, "")) ??
                derive(e, n);
              if (!f) warn(`${e.label} has no field "${n}"`);
              return f ? [f.name] : [];
            }),
          ),
        ];
        b.where = conds(e, b.where);
        b.actions = actions(e, b.actions);
        if (!b.readonly)
          b.actions.push(
            ...e.actions.filter((a) => !b.actions.some((x) => same(x.label, a.label))),
          );
        const sort = b.sort && field(e, b.sort.field);
        if (sort) b.sort!.field = sort.name;
        else delete b.sort;
        if (b.kind === "board") {
          const f = (b.by && field(e, b.by)) || e.fields.find((x) => x.type === "enum");
          if (f?.type === "enum") b.by = f.name;
          else {
            warn(`board ${e.label} needs a field with fixed options`);
            b.kind = "cards";
          }
        }
        return b;
      }
    }
    return b;
  };
  for (const p of app.pages) p.blocks = walk(p.blocks);

  // Every editable list already has these dialogs, and an "Edit" form on a page would add a record.
  for (const p of app.pages) {
    const lists = p.blocks.flatMap((b) =>
      "actions" in b && b.kind !== "detail" && !b.readonly ? [b.entity] : [],
    );
    let dropped: string | undefined;
    p.blocks = p.blocks.filter((b) => {
      if (
        b.kind !== "form" ||
        !b.entity ||
        !(
          /^(edit|update|delete)\b/i.test(b.title) ||
          (/^(add|new|create)\b/i.test(b.title) && lists.includes(b.entity))
        )
      )
        return true;
      dropped = b.entity;
      return false;
    });
    if (dropped && !p.blocks.length)
      p.blocks.push({
        kind: "table",
        entity: dropped,
        fields: [],
        where: [],
        readonly: false,
        actions: [...entity(dropped)!.actions],
      });
  }

  // Silence means default. Every record type is listed somewhere, and opens with its linked records.
  const listing = (kind: "table" | "detail", e: Entity): Block => ({
    kind,
    entity: e.name,
    fields: [],
    where: [],
    readonly: false,
    actions: e.actions,
  });
  const any = (bs: Block[], test: (b: Block) => boolean): boolean =>
    bs.some((b) => test(b) || ("kids" in b && any(b.kids, test)));
  const shown = (test: (b: Block) => boolean) => app.pages.some((p) => any(p.blocks, test));
  // Lists beside an opened record show only what belongs to it.
  const complete = app.pages
    .filter((p) => !any(p.blocks, (b) => b.kind === "detail"))
    .map((p) => p.blocks);
  const add = (name: string, blocks: Block[]) => {
    const page = app.pages.find((p) => same(p.name, name));
    if (page) page.blocks.push(...blocks);
    else app.pages.push({ name, blocks });
  };
  for (const e of app.entities) {
    if (
      !complete.some((bs) =>
        any(
          bs,
          (b) =>
            (b.kind === "form" && b.entity === e.name) ||
            ("actions" in b && b.entity === e.name && !b.limit && !b.where.length),
        ),
      )
    )
      add(e.label, [listing("table", e)]);
  }
  for (const e of app.entities) {
    const linked = app.entities.filter((x) => x !== e && x.fields.some((f) => f.ref === e.name));
    if (
      linked.length &&
      !shown((b) => b.kind === "detail" && b.entity === e.name) &&
      shown((b) => (b.kind === "table" || b.kind === "board") && b.entity === e.name && !b.readonly)
    )
      add(`${e.label} details`, [listing("detail", e), ...linked.map((x) => listing("table", x))]);
  }
}

/**
 * Small models sometimes start over or repeat lines forever. Returns where that begins, or -1.
 * Call it while streaming: stop the request there and parse what came before.
 */
export function findLoop(src: string): number {
  const seen = new Set<string>();
  let section = new Set<string>();
  let depth = -1;
  const lines: string[] = [];
  const starts: number[] = [];
  /** The last `times` groups of k lines are equal. */
  const periodic = (k: number, times: number, same: (a: string, b: string) => boolean) => {
    const n = lines.length;
    if (k * times > n) return false;
    for (let i = n - 1; i >= n - k * (times - 1); i--)
      if (!same(lines[i]!, lines[i - k]!)) return false;
    return true;
  };
  const counted = (a: string, b: string) => a.replace(/\d+/g, "#") === b.replace(/\d+/g, "#");
  let at = 0;
  for (const raw of src.split("\n").slice(0, -1)) {
    const line = raw.trimEnd();
    if (line.trim()) {
      const indent = line.search(/\S/);
      if (isHeader(line.trim(), indent)) {
        // A section that was already written: the model is rewriting its answer.
        if (seen.has(squash(line))) return at;
        seen.add(squash(line));
        section = new Set();
        depth = -1;
      } else {
        if (depth < 0) depth = indent;
        // The same block twice in one section, except buttons and copy.
        const block =
          indent === depth && /^\s*(action|form|table|stat|chart|board|cards|detail)\b/.test(line);
        if (block && section.has(line)) return at;
        section.add(line);
      }
      lines.push(line);
      starts.push(at);
      const n = lines.length;
      for (let k = 1; k <= 12; k++) {
        if (periodic(k, 2, (a, b) => a === b)) return starts[n - k]!;
        // "page Copy 2", "page Copy 3", "page Copy 4"
        if (/\d/.test(lines.slice(-k).join()) && periodic(k, 4, counted)) return starts[n - 3 * k]!;
      }
    }
    at += raw.length + 1;
  }
  return -1;
}
