/** Brief AST -> OpenUI Lang. Layout, state, queries, modals and actions are derived here, not generated. */
import { key, label, parse, type Agg, type App, type Block, type Cond, type Entity, type Field } from "./parse";

const q = (v: unknown) => JSON.stringify(v);
const id = (s: string) => s.replace(/[^A-Za-z0-9]/g, "_");
const SAFE_URL = /^(https?:\/\/|mailto:)/i;

const GOOD = /^(done|active|won|paid|completed?|approved|published|delivered|confirmed|available|resolved|instock|success|healthy|open|hired|accepted|present|passed)$/;
const BAD = /^(lost|overdue|cancell?ed|rejected|failed|blocked|urgent|critical|high|expired|outofstock|error|inactive|absent|unpaid|churned|noshow)$/;
const WARN = /^(pending|inprogress|medium|review|inreview|draft|onhold|waiting|lowstock|partial|negotiation|processing|late|interview)$/;
const tone = (o: string) => (GOOD.test(key(o)) ? "success" : BAD.test(key(o)) ? "danger" : WARN.test(key(o)) ? "warning" : "neutral");

export function compile(source: string | App): string {
  const app = typeof source === "string" ? parse(source) : source;
  const out: string[] = [];
  const queries: { name: string; entity: string }[] = [];
  const edited = new Set<string>();
  const removable = new Set<string>();
  let n = 0;
  const def = (prefix: string, expr: string) => {
    const name = `${prefix}${++n}`;
    out.push(`${name} = ${expr}`);
    return name;
  };
  const entity = (name: string) => app.entities.find((e) => e.name === name)!;
  const pageId = (name: string) => id(key(name));
  const hasDetail = (blocks: Block[], e: string): boolean =>
    blocks.some((b) => (b.kind === "detail" && b.entity === e) || ("kids" in b && hasDetail(b.kids, e)));
  const detailPage = (e: string) => app.pages.find((p) => hasDetail(p.blocks, e));

  const query = (e: string, tool: string, args: string, init: string) => {
    const name = def("q", `Query(${q(tool)}, ${args}, ${init})`);
    queries.push({ name, entity: e });
    return name;
  };
  const wherePart = (cs: Cond[], extra: string[] = []) =>
    `[${[...cs.map((c) => `{field: ${q(c.field)}, op: ${q(c.op)}, value: ${q(c.value)}}`), ...extra].join(", ")}]`;
  const aggregate = (a: Agg) =>
    query(a.entity, "aggregate", `{entity: ${q(a.entity)}, fn: ${q(a.fn)}, field: ${q(a.field ?? "")}, by: ${q(a.by ?? "")}, where: ${wherePart(a.where)}}`, `{value: 0, text: "–", rows: []}`);
  /** Runs after a write: refetch what can have changed. Placeholder because later blocks add queries. */
  const refresh = (e: string) => `\u0001${e}\u0002`;

  // ── Forms ──
  const input = (f: Field, v: string): string => {
    const rules: Record<string, boolean> = {};
    if (f.required) rules["required"] = true;
    if (f.type === "email" || f.type === "url") rules[f.type] = true;
    if (["number", "money", "percent"].includes(f.type)) rules["numeric"] = true;
    const r = Object.keys(rules).length ? `{${Object.keys(rules).map((k) => `${k}: true`).join(", ")}}` : "null";
    const name = q(v.slice(1));
    const select = (items: string) => `Select(${name}, ${items}, "Select…", ${r}, ${v})`;
    if (f.type === "enum") return select(`[${f.options!.map((o) => `SelectItem(${q(o)}, ${q(label(o))})`).join(", ")}]`);
    if (f.type === "bool") return select(`[SelectItem("true", "Yes"), SelectItem("false", "No")]`);
    if (f.type === "ref") {
      const opts = query(f.ref!, "list", `{entity: ${q(f.ref)}}`, "{rows: []}");
      return select(`@Each(${opts}.rows, "o", SelectItem(o.id, o._label))`);
    }
    if (f.type === "long") return `TextArea(${name}, "", 4, ${r}, ${v})`;
    if (f.type === "date") return `DatePicker(${name}, "single", ${r}, ${v})`;
    const t = f.type === "email" || f.type === "url" ? f.type : rules["numeric"] ? "number" : "text";
    return `Input(${name}, "", ${q(t)}, ${r}, ${v})`;
  };
  const stateVar = (e: string, f: string) => `$${id(e)}_${id(f)}`;
  const initial = (f: Field) => q(f.default ?? (f.type === "enum" ? f.options![0] : f.type === "bool" ? "false" : ""));
  const formFields = (scope: string, fields: Field[]) =>
    fields.map((f) => {
      const v = stateVar(scope, f.name);
      out.push(`${v} = ${initial(f)}`);
      return `FormControl(${q(f.label)}, ${input(f, v)})`;
    }).join(", ");
  const values = (scope: string, fields: Field[]) => `{${fields.map((f) => `${id(f.name)}: ${stateVar(scope, f.name)}`).join(", ")}}`;
  const reset = (scope: string, fields: Field[]) => `@Reset(${fields.map((f) => stateVar(scope, f.name)).join(", ")})`;

  // ── Editor and delete confirmation: one of each per entity, shared by every page ──
  const openNew = (e: Entity) => (edited.add(e.name), `Action([@Set($${id(e.name)}__id, ""), ${reset(e.name, e.fields)}, @Set($${id(e.name)}__open, true)])`);
  const openEdit = (e: Entity, row: string) =>
    (edited.add(e.name), `Action([@Set($${id(e.name)}__id, ${row}.id), ${e.fields.map((f) => `@Set(${stateVar(e.name, f.name)}, ${row}.${id(f.name)})`).join(", ")}, @Set($${id(e.name)}__open, true)])`);
  const openDelete = (e: Entity, row: string) => (removable.add(e.name), `Action([@Set($${id(e.name)}__del, ${row}.id), @Set($${id(e.name)}__delopen, true)])`);
  const modals = () => {
    const ms: string[] = [];
    for (const name of edited) {
      const e = entity(name);
      const s = `$${id(name)}`;
      out.push(`${s}__id = ""`, `${s}__open = false`);
      const fields = formFields(name, e.fields);
      const save = def("m", `Mutation("save", {entity: ${q(name)}, id: ${s}__id, values: ${values(name, e.fields)}})`);
      const btns = `Buttons([Button("Save", Action([@Run(${save}), ${refresh(name)}@Set(${s}__open, false)]), "primary"), Button("Cancel", @Set(${s}__open, false), "secondary")])`;
      ms.push(def("modal", `Modal(${s}__id == "" ? ${q(`New ${label(name).toLowerCase()}`)} : ${q(`Edit ${label(name).toLowerCase()}`)}, ${s}__open, [Form(${q(name)}, ${btns}, [${fields}])])`));
    }
    for (const name of removable) {
      const s = `$${id(name)}`;
      out.push(`${s}__del = ""`, `${s}__delopen = false`);
      const del = def("m", `Mutation("remove", {entity: ${q(name)}, id: ${s}__del})`);
      ms.push(def("modal", `Modal(${q(`Delete ${label(name).toLowerCase()}?`)}, ${s}__delopen, [TextContent("This cannot be undone."), Buttons([Button("Delete", Action([@Run(${del}), ${refresh(name)}@Set(${s}__delopen, false)]), "primary", "destructive"), Button("Cancel", @Set(${s}__delopen, false), "secondary")])], "sm")`));
    }
    return ms;
  };

  // ── Blocks ──
  const cell = (f: Field, row: string) =>
    f.type === "enum"
      ? `Tag(${row}._.${id(f.name)}, null, "sm", ${f.options!.filter((o) => tone(o) !== "neutral").map((o) => `${row}.${id(f.name)} == ${q(o)} ? ${q(tone(o))} : `).join("")}"neutral")`
      : f.type === "bool"
        ? `Tag(${row}._.${id(f.name)}, null, "sm", ${row}.${id(f.name)} == "true" ? "success" : "neutral")`
        : `TextContent(${row}._.${id(f.name)})`;

  type Listing = Extract<Block, { kind: "table" | "cards" | "board" | "detail" }>;
  const rowButtons = (b: Listing, e: Entity, row: string): string[] => {
    const btn = (l: string, a: string, extra = `"secondary", "normal", "extra-small"`) => `Button(${q(l)}, ${a}, ${extra})`;
    const res: string[] = [];
    const page = detailPage(e.name);
    if (page && b.kind !== "detail") res.push(btn("Open", `Action([@Set($${id(e.name)}__sel, ${row}.id), @Set($page, ${q(pageId(page.name))})])`));
    for (const a of b.actions) {
      out.push(`$act${n + 1} = ""`);
      const target = `$act${n + 1}`;
      const m = def("m", `Mutation("save", {entity: ${q(e.name)}, id: ${target}, values: {${a.sets.map((c) => `${id(c.field)}: ${q(c.value)}`).join(", ")}}})`);
      const button = btn(a.label, `Action([@Set(${target}, ${row}.id), @Run(${m})${refresh(e.name) ? `, ${refresh(e.name)}` : ""}@Reset(${target})])`);
      const guard = a.where.map((c) => `${row}.${id(c.field)} ${c.op === "contains" ? "==" : c.op} ${q(c.value)}`).join(" && ");
      res.push(guard ? `${guard} ? ${button} : null` : button);
    }
    if (!b.readonly) {
      res.push(btn("Edit", openEdit(e, row)));
      if (b.kind === "table") res.push(btn("Delete", openDelete(e, row), `"tertiary", "destructive", "extra-small"`));
    }
    return res;
  };

  const listing = (b: Listing, page: Block[]): string => {
    const e = entity(b.entity);
    const visible = b.fields.length ? b.fields.map((x) => e.fields.find((f) => f.name === x)!) : e.fields.filter((f) => f.type !== "long" && f.type !== "image").slice(0, 7);
    if (b.kind === "detail") {
      const s = `$${id(e.name)}__sel`;
      const one = query(e.name, "get", `{entity: ${q(e.name)}, id: ${s}}`, "{id: \"\", _: {}, _label: \"\"}");
      const fields = b.fields.length ? visible : e.fields;
      const rows = fields.filter((f) => f.type !== "long").map((f) => `{left: ${q(f.label)}, right: "" + ${one}._.${id(f.name)}}`);
      const long = fields.filter((f) => f.type === "long").map((f) => `InlineHeader(${q(f.label)}, "" + ${one}._.${id(f.name)})`);
      const buttons = rowButtons(b, e, one);
      return def("detail", `Card([CardHeader("" + ${one}._label), EntityList([${rows.join(", ")}])${long.map((x) => `, ${x}`).join("")}${buttons.length ? `, Stack([${buttons.join(", ")}], "row", "s")` : ""}])`);
    }
    // Next to a detail block, related records are limited to the selected one.
    const parents = e.fields.filter((f) => f.type === "ref" && hasDetail(page, f.ref!));
    const scoped = parents.map((f) => `{field: ${q(f.name)}, op: "==", value: $${id(f.ref!)}__sel, first: ${q(f.ref)}}`);
    const args = [`entity: ${q(e.name)}`, `where: ${wherePart(b.where, scoped)}`];
    if (b.sort) args.push(`sort: ${q(b.sort.field)}`, `desc: ${b.sort.desc}`);
    if (b.limit) args.push(`limit: ${b.limit}`);
    const controls: string[] = [];
    if (!b.limit && !b.readonly) {
      const s = `$search${++n}`;
      out.push(`${s} = ""`);
      args.push(`search: ${s}`);
      controls.push(`Input(${q(s.slice(1))}, ${q(`Search ${label(e.name).toLowerCase()}…`)}, "text", null, ${s})`);
      const filters = visible.filter((f) => f.type === "enum" && f.name !== b.by && !b.where.some((c) => c.field === f.name)).slice(0, 2);
      const parts = filters.map((f) => {
        const v = `$filter${++n}`;
        out.push(`${v} = "all"`);
        controls.push(`Select(${q(v.slice(1))}, [SelectItem("all", ${q(`${f.label}: all`)}), ${f.options!.map((o) => `SelectItem(${q(o)}, ${q(label(o))})`).join(", ")}], null, null, ${v})`);
        return `${id(f.name)}: ${v}`;
      });
      if (parts.length) args.push(`filters: {${parts.join(", ")}}`);
      controls.push(`Button(${q(`New ${label(e.name).toLowerCase()}`)}, ${openNew(e)}, "primary")`);
    }
    const data = query(e.name, "list", `{${args.join(", ")}}`, "{rows: []}");
    const bar = controls.length ? `Stack([${controls.join(", ")}], "row", "s", "center", "start", true), ` : "";
    const empty = `TextContent(${q(`No ${label(e.name).toLowerCase()} records yet.`)}, "small")`;

    if (b.kind === "table") {
      const cols = visible.map((f) =>
        f.type === "enum" || f.type === "bool"
          ? `Col(${q(f.label)}, @Each(${data}.rows, "r", ${cell(f, "r")}))`
          : `Col(${q(f.label)}, ${data}.rows._.${id(f.name)}${["money", "number", "percent"].includes(f.type) ? `, "number"` : ""})`);
      const btns = rowButtons(b, e, "r");
      if (btns.length) cols.push(`Col("", @Each(${data}.rows, "r", Stack([${btns.join(", ")}], "row", "xs")), "action")`);
      return def("table", `Card([${bar}@Count(${data}.rows) > 0 ? Table([${cols.join(", ")}]) : ${empty}])`);
    }
    const [head, ...rest] = visible;
    const image = e.fields.find((f) => f.type === "image" && (!b.fields.length || b.fields.includes(f.name)));
    const body = (row: string) => {
      const btns = rowButtons(b, e, row);
      return `Card([${image ? `${row}.${id(image.name)} != "" ? ImageBlock(${row}.${id(image.name)}) : null, ` : ""}TextContent("" + ${row}._.${id(head!.name)}, "large-heavy")${rest.filter((f) => f !== image && f.name !== b.by).map((f) => `, ${f.type === "enum" ? cell(f, row) : `TextContent("${f.label}: " + ${row}._.${id(f.name)}, "small")`}`).join("")}${btns.length ? `, Stack([${btns.join(", ")}], "row", "xs", "start", "start", true)` : ""}], "card")`;
    };
    if (b.kind === "board") {
      const f = e.fields.find((x) => x.name === b.by)!;
      const cols = f.options!.map((o) => `Card([TextContent(${q(label(o))}, "small-heavy"), Stack(@Each(@Filter(${data}.rows, ${q(id(f.name))}, "==", ${q(o)}), "r", ${body("r")}), "column", "s")], "sunk")`);
      return def("board", `Stack([${bar}Stack([${cols.join(", ")}], "row", "m", "start", "start", true)])`);
    }
    return def("cards", `Stack([${bar}@Count(${data}.rows) > 0 ? Stack(@Each(${data}.rows, "r", ${body("r")}), "row", "m", "stretch", "start", true) : ${empty}])`);
  };

  const block = (b: Block, page: Block[]): string => {
    switch (b.kind) {
      case "text":
        return /^(\s*([-*#>|]|\d+\.)|.*\n)/.test(b.text) ? `MarkDownRenderer(${q(b.text)})` : `TextContent(${q(b.text)})`;
      case "note":
        return `Callout(${q(b.variant)}, ${q(b.title)}, ${q(b.text)})`;
      case "stat": {
        const names = b.aggs.map(aggregate);
        const plain = b.aggs.length === 1 && b.expr === "{0}";
        const math = b.expr.replace(/\{(\d+)\}/g, (_, i) => `${names[+i]}.value`);
        // Anything besides numbers and arithmetic is text the model wrote, never an expression.
        const isMath = names.length > 0 && /^[\d\s.+\-*/()]*$/.test(b.expr.replace(/\{\d+\}/g, ""));
        const value = plain ? `${names[0]}.text` : isMath ? `"" + @Round(${math}, 1)` : q(b.expr.replace(/^["']|["']$/g, "").replace(/\{\d+\}/g, ""));
        return `Card([TextContent(${q(b.label)}, "small"), TextContent(${value}, "large-heavy")], "card")`;
      }
      case "chart": {
        const d = aggregate(b.agg);
        const args = `${d}.rows.label`;
        const title = `CardHeader(${q(b.label)})`;
        if (b.shape === "pie") return `Card([${title}, PieChart(${args}, ${d}.rows.value, "donut")])`;
        const c = { bar: "BarChart", hbar: "HorizontalBarChart", line: "LineChart", area: "AreaChart" }[b.shape];
        return `Card([${title}, ${c}(${args}, [Series(${q(label(b.agg.field ?? b.agg.entity))}, ${d}.rows.value)])])`;
      }
      case "table": case "cards": case "board": case "detail":
        return listing(b, page);
      case "button":
        return `Buttons([${button(b)}])`;
      case "form": {
        const scope = `form${++n}`;
        const e = b.entity ? entity(b.entity) : undefined;
        const fields = e?.fields ?? b.fields;
        const controls = formFields(scope, fields);
        out.push(`$${scope}__ok = false`);
        const save = def("m", `Mutation("save", {entity: ${q(e?.name ?? `form:${b.title}`)}, id: "", values: ${values(scope, fields)}})`);
        const go = `Action([@Run(${save}), ${e ? refresh(e.name) : ""}@Set($${scope}__ok, true)${e ? `, ${reset(scope, fields)}` : ""}])`;
        return def("form", `Card([CardHeader(${q(label(b.title))}), Callout("success", "Saved", "Your changes were saved.", $${scope}__ok), Form(${q(scope)}, Buttons([Button(${e ? `"Save"` : `"Submit"`}, ${go}, "primary")]), [${controls}])])`);
      }
      case "steps":
        return `Steps([${b.items.map((i) => `StepsItem(${q(i.title)}, ${q(i.text)})`).join(", ")}])`;
      case "faq":
        return `Accordion([${b.items.map((i, k) => `AccordionItem("faq${k}", ${q(i.title)}, [TextContent(${q(i.text)})])`).join(", ")}])`;
      case "row":
        return `Stack([${b.kids.map((k) => block(k, page)).join(", ")}], "row", "m", "stretch", "start", true)`;
      case "card":
        return `Card([${[b.title ? `CardHeader(${q(b.title)})` : "", ...layout(b.kids, page)].filter(Boolean).join(", ")}])`;
      case "tabs":
        return `Tabs([${b.kids.map((k, i) => `TabItem("tab${i}", ${q(("title" in k && k.title) || `Tab ${i + 1}`)}, [${layout("kids" in k ? k.kids : [k], page).join(", ")}])`).join(", ")}])`;
      case "tab":
        return `Stack([${layout(b.kids, page).join(", ")}])`;
    }
  };
  const button = (b: Extract<Block, { kind: "button" }>) => {
    const a = b.action;
    const act =
      a.kind === "page" ? `@Set($page, ${q(pageId(a.target))})`
      : a.kind === "new" ? openNew(entity(a.target))
      : a.kind === "url" && SAFE_URL.test(a.target) ? `@OpenUrl(${q(a.target)})`
      : `@ToAssistant(${q(b.label)})`;
    return `Button(${q(b.label)}, ${act}, "primary")`;
  };
  /** Neighbouring stats, charts, plain cards and buttons share a row, so the model never writes layout. */
  const layout = (blocks: Block[], page: Block[]): string[] => {
    const res: string[] = [];
    for (let i = 0; i < blocks.length; ) {
      const kind = blocks[i]!.kind;
      let j = i + 1;
      if (["stat", "chart", "card", "button"].includes(kind)) while (blocks[j]?.kind === kind) j++;
      const group = blocks.slice(i, j);
      if (kind === "button") res.push(`Buttons([${group.map((b) => button(b as Extract<Block, { kind: "button" }>)).join(", ")}])`);
      else if (group.length === 1) res.push(block(group[0]!, page));
      else res.push(`Stack([${group.map((b) => block(b, page)).join(", ")}], "row", "m", "stretch", "start", true)`);
      i = j;
    }
    return res;
  };

  // ── Program ──
  const pages = app.pages.map((p) => ({ name: p.name, id: pageId(p.name), expr: def("page", `Stack([${[`TextContent(${q(p.name)}, "large-heavy")`, ...layout(p.blocks, p.blocks)].join(", ")}], "column", "l")`), detail: p.blocks.some((b) => b.kind === "detail") }));
  const ms = modals();
  const selected = app.entities.filter((e) => detailPage(e.name)).map((e) => `$${id(e.name)}__sel = ""`);
  const nav = pages.filter((p) => !p.detail || pages.length === 1);
  const head = [
    `root = Stack([header, ${pages.map((p) => `$page == ${q(p.id)} ? ${p.expr} : null`).join(", ")}${ms.map((m) => `, ${m}`).join("")}], "column", "l")`,
    `$page = ${q((nav[0] ?? pages[0])?.id ?? "")}`,
    `header = Stack([TextContent(${q(app.title)}, "large-heavy")${nav.length > 1 ? `, Buttons([${nav.map((p) => `Button(${q(p.name)}, @Set($page, ${q(p.id)}), $page == ${q(p.id)} ? "primary" : "tertiary", "normal", "small")`).join(", ")}])` : ""}], "row", "l", "center", "start", true)`,
    ...selected,
  ];
  // A write to X also changes lists that show X's label through a reference.
  const affects = (e: string) => new Set([e, ...app.entities.filter((x) => x.fields.some((f) => f.ref === e)).map((x) => x.name)]);
  return [...head, ...out].join("\n").replace(/\u0001([^\u0002]*)\u0002/g, (_, e: string) => {
    const hit = affects(e);
    return queries.filter((x) => hit.has(x.entity)).map((x) => `@Run(${x.name}), `).join("");
  });
}
