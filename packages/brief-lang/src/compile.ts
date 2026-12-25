/** Brief AST -> OpenUI Lang. Layout, state, queries, dialogs and actions are derived here, not generated. */
import {
  key,
  label,
  parse,
  type Agg,
  type App,
  type Block,
  type Cond,
  type Entity,
  type Field,
  type Listing,
} from "./parse";

const q = (v: unknown) => JSON.stringify(v);
const SAFE_URL = /^(https?:\/\/|mailto:)/i;
const GOOD =
  /^(done|active|won|paid|completed?|approved|published|delivered|confirmed|available|resolved|instock|success|healthy|open|hired|accepted|present|passed|aktiv|bezahlt|erledigt)$/;
const BAD =
  /^(lost|overdue|cancell?ed|rejected|failed|blocked|urgent|critical|high|expired|outofstock|error|inactive|absent|unpaid|churned|noshow|inaktiv|offen)$/;
const WARN =
  /^(pending|inprogress|medium|review|inreview|draft|onhold|waiting|lowstock|partial|negotiation|processing|late|interview)$/;
const tone = (o: string) =>
  GOOD.test(key(o))
    ? "success"
    : BAD.test(key(o))
      ? "danger"
      : WARN.test(key(o))
        ? "warning"
        : "neutral";
const isNumber = (f: Field) => f.type === "number" || f.type === "money" || f.type === "percent";
const EDIT = `"secondary", "normal", "extra-small"`;

/** What the blocks of one page share: the opened record, when the page has a detail block. */
interface Ctx {
  selected: Map<string, string>;
}

export interface CompileOptions {
  /** Code for `widget` blocks by title. Without it, a list of the same records takes its place. */
  widgets?: Record<string, string>;
  /** Raise it when stored records changed, so that the running app reloads them. */
  revision?: number;
}

export function compile(
  source: string | App,
  { widgets = {}, revision }: CompileOptions = {},
): string {
  const app = typeof source === "string" ? parse(source) : source;
  const out: string[] = [];
  const queries: { name: string; entity: string }[] = [];
  const edited = new Set<string>();
  const removable = new Set<string>();
  // Names count per page, so a page added later leaves the state of the others alone.
  let n = 0;
  let scope = "";
  const id = (prefix: string) => `${prefix}${++n}${scope}`;
  const def = (prefix: string, expr: string) => {
    const name = id(prefix);
    out.push(`${name} = ${expr}`);
    return name;
  };
  const entity = (name: string) => app.entities.find((e) => e.name === name)!;
  const some = (blocks: Block[], test: (b: Block) => boolean): boolean =>
    blocks.some((b) => test(b) || ("kids" in b && some(b.kids, test)));
  const detailPage = (e: string) =>
    app.pages.find((p) => some(p.blocks, (b) => b.kind === "detail" && b.entity === e));
  /** Calculated fields are shown but never edited. */
  const editable = (e: Entity) => e.fields.filter((f) => !f.formula);
  const lower = (e: Entity) =>
    /^\p{Lu}\p{Ll}/u.test(e.label) && !/[^\x00-\x7f]/.test(e.label)
      ? e.label.toLowerCase()
      : e.label;

  const query = (e: string, tool: string, args: string, init: string) => {
    const name = def(
      "q",
      `Query(${q(tool)}, {entity: ${q(e)}${revision ? `, revision: ${revision}` : ""}${args ? `, ${args}` : ""}}, ${init})`,
    );
    queries.push({ name, entity: e });
    return name;
  };
  const cond = (c: Cond): string =>
    c.any
      ? `{any: [${c.any.map((g) => `[${g.map(cond).join(", ")}]`).join(", ")}]}`
      : `{field: ${q(c.field)}, op: ${q(c.op)}, value: ${q(c.value)}}`;
  /** Beside a detail block, everything that links to its record is limited to it. */
  const parentsOf = (e: Entity, ctx: Ctx) =>
    [...ctx.selected].flatMap(([parent, row]) => {
      const fields = e.fields.filter((f) => f.ref === parent).map((f) => f.name);
      return fields.length ? [{ fields, row }] : [];
    });
  const where = (e: Entity, cs: Cond[], ctx: Ctx) =>
    `where: [${[...cs.map(cond), ...parentsOf(e, ctx).map((p) => `{field: ${q(p.fields.join("|"))}, op: "==", value: ${p.row}.id}`)].join(", ")}]`;
  const aggregate = (a: Agg, ctx: Ctx) =>
    query(
      a.entity,
      "aggregate",
      `fn: ${q(a.fn)}, field: ${q(a.field ?? "")}, by: ${q(a.by ?? "")}, ${where(entity(a.entity), a.where, ctx)}`,
      `{value: 0, text: "–", rows: []}`,
    );
  /** Runs after a write: refetch what can have changed. Placeholder because later blocks add queries. */
  const refresh = (e: string) => `\u0001${e}\u0002`;

  // ── Forms ──
  const input = (f: Field, v: string): string => {
    const rules = [
      f.required && "required",
      (f.type === "email" || f.type === "url") && f.type,
      isNumber(f) && "numeric",
    ].filter(Boolean);
    const r = rules.length ? `{${rules.map((k) => `${k}: true`).join(", ")}}` : "null";
    const name = q(v.slice(1));
    const select = (items: string) => `Select(${name}, ${items}, "Select…", ${r}, ${v})`;
    switch (f.type) {
      case "enum":
        return select(
          `[${f.options!.map((o) => `SelectItem(${q(o)}, ${q(label(o))})`).join(", ")}]`,
        );
      case "bool":
        return select(`[SelectItem("true", "Yes"), SelectItem("false", "No")]`);
      case "ref":
        return select(
          `@Each(${query(f.ref!, "list", "", "{rows: []}")}.rows, "o", SelectItem(o.id, o._label))`,
        );
      case "long":
        return `TextArea(${name}, "", 4, ${r}, ${v})`;
      case "date":
        return `DatePicker(${name}, "single", ${r}, ${v})`;
      default:
        return `Input(${name}, "", ${q(isNumber(f) ? "number" : f.type === "email" || f.type === "url" ? f.type : "text")}, ${r}, ${v})`;
    }
  };
  const initial = (f: Field) =>
    f.type === "date"
      ? /^\d{4}-\d\d-\d\d/.test(f.default ?? "")
        ? `${f.default!.slice(0, 10)}T00:00`
        : /^(today|now)/i.test(f.default ?? "")
          ? new Date().toISOString()
          : ""
      : (f.default ?? (f.type === "enum" ? f.options![0]! : f.type === "bool" ? "false" : ""));
  const formFields = (scope: string, fields: Field[]) =>
    fields
      .map((f) => {
        const v = `$${scope}_${f.name}`;
        out.push(`${v} = ${q(initial(f))}`);
        return `FormControl(${q(f.label)}, ${input(f, v)})`;
      })
      .join(", ");
  const values = (scope: string, fields: Field[]) =>
    `{${fields.map((f) => `${f.name}: $${scope}_${f.name}`).join(", ")}}`;
  const reset = (scope: string, fields: Field[]) =>
    fields.length ? [`@Reset(${fields.map((f) => `$${scope}_${f.name}`).join(", ")})`] : [];

  // ── Editor and delete confirmation: one of each per record type, shared by every page ──
  const openNew = (e: Entity, ctx: Ctx) => {
    edited.add(e.name);
    const preset = parentsOf(e, ctx).map((p) => `@Set($${e.name}_${p.fields[0]}, ${p.row}.id)`);
    return `Action([${[`@Set($${e.name}__id, "")`, ...reset(e.name, editable(e)), ...preset, `@Set($${e.name}__open, true)`].join(", ")}])`;
  };
  const openEdit = (e: Entity, row: string) => {
    edited.add(e.name);
    return `Action([${[`@Set($${e.name}__id, ${row}.id)`, ...editable(e).map((f) => `@Set($${e.name}_${f.name}, ${row}.${f.name})`), `@Set($${e.name}__open, true)`].join(", ")}])`;
  };
  const openDelete = (e: Entity, row: string) => {
    removable.add(e.name);
    return `Action([@Set($${e.name}__del, ${row}.id), @Set($${e.name}__delopen, true)])`;
  };
  const dialogs = () => {
    const res: string[] = [];
    for (const name of edited) {
      const e = entity(name);
      out.push(`$${name}__id = ""`, `$${name}__open = false`);
      const fields = formFields(name, editable(e));
      const save = def(
        "m",
        `Mutation("save", {entity: ${q(name)}, id: $${name}__id, values: ${values(name, editable(e))}})`,
      );
      const buttons = `Buttons([Button("Save", Action([@Run(${save}), ${refresh(name)}@Set($${name}__open, false)]), "primary"), Button("Cancel", @Set($${name}__open, false), "secondary")])`;
      res.push(
        def(
          "dialog",
          `Modal($${name}__id == "" ? ${q(`New ${lower(e)}`)} : ${q(`Edit ${lower(e)}`)}, $${name}__open, [${save}.status == "error" ? Callout("error", "Not saved", "" + ${save}.error) : null, Form(${q(name)}, ${buttons}, [${fields}])])`,
        ),
      );
    }
    for (const name of removable) {
      out.push(`$${name}__del = ""`, `$${name}__delopen = false`);
      const del = def("m", `Mutation("remove", {entity: ${q(name)}, id: $${name}__del})`);
      res.push(
        def(
          "dialog",
          `Modal(${q(`Delete ${lower(entity(name))}?`)}, $${name}__delopen, [TextContent("This cannot be undone."), Buttons([Button("Delete", Action([@Run(${del}), ${refresh(name)}@Set($${name}__delopen, false)]), "primary", "destructive"), Button("Cancel", @Set($${name}__delopen, false), "secondary")])], "sm")`,
        ),
      );
    }
    return res;
  };

  // ── Record listings ──
  const cell = (f: Field, row: string) =>
    f.type === "enum"
      ? `Stack([Tag(${row}._.${f.name}, null, "sm", ${f
          .options!.filter((o) => tone(o) !== "neutral")
          .map((o) => `${row}.${f.name} == ${q(o)} ? ${q(tone(o))} : `)
          .join("")}"neutral")], "row")`
      : f.type === "bool"
        ? `Stack([Tag(${row}._.${f.name}, null, "sm", ${row}.${f.name} == "true" ? "success" : "neutral")], "row")`
        : `TextContent("" + ${row}._.${f.name})`;
  /** Conditions of row actions are evaluated by the store, so they behave exactly like `where`. */
  const guards = (b: Listing) => {
    const g = b.actions
      .map((a, i) => (a.where.length ? `a${i}: [${a.where.map(cond).join(", ")}]` : ""))
      .filter(Boolean);
    return g.length ? `, guards: {${g.join(", ")}}` : "";
  };
  const rowButtons = (b: Listing, e: Entity, row: string): string[] => {
    const res: string[] = [];
    const page = detailPage(e.name);
    if (page && b.kind !== "detail")
      res.push(
        `Button("Open", Action([@Set($${e.name}__sel, ${row}.id), @Set($page, ${q(page.name)})]), ${EDIT})`,
      );
    b.actions.forEach((a, i) => {
      const target = id("$row");
      out.push(`${target} = ""`);
      const m = def(
        "m",
        `Mutation("save", {entity: ${q(e.name)}, id: ${target}, values: {${a.sets.map((c) => `${c.field}: ${q(c.value)}`).join(", ")}}})`,
      );
      const button = `Button(${q(a.label)}, Action([@Set(${target}, ${row}.id), @Run(${m}), ${refresh(e.name)}@Reset(${target})]), ${EDIT})`;
      res.push(a.where.length ? `${row}._can.a${i} ? ${button} : null` : button);
    });
    if (!b.readonly) {
      res.push(`Button("Edit", ${openEdit(e, row)}, ${EDIT})`);
      if (b.kind !== "board")
        res.push(
          `Button("Delete", ${openDelete(e, row)}, "tertiary", "destructive", "extra-small")`,
        );
    }
    return res;
  };

  const listing = (b: Listing, ctx: Ctx): string => {
    const e = entity(b.entity);
    const own = e.fields.filter((f) => !f.derived);
    const short = own.filter((f) => f.type !== "long" && f.type !== "image").slice(0, 7);
    const visible = b.fields.length
      ? b.fields.map((x) => e.fields.find((f) => f.name === x)!)
      : short.length
        ? short
        : own;
    if (b.kind === "detail") {
      const one = ctx.selected.get(e.name)!;
      const fields = b.fields.length ? visible : own;
      const rows = fields
        .filter((f) => f.type !== "long")
        .map((f) => `{left: ${q(f.label)}, right: "" + ${one}._.${f.name}}`);
      const long = fields
        .filter((f) => f.type === "long")
        .map((f) => `InlineHeader(${q(f.label)}, "" + ${one}._.${f.name})`);
      const buttons = rowButtons(b, e, one);
      return def(
        "detail",
        `Card([${[`CardHeader("" + ${one}._label)`, `EntityList([${rows.join(", ")}])`, ...long, ...(buttons.length ? [`Stack([${buttons.join(", ")}], "row", "s")`] : [])].join(", ")}])`,
      );
    }
    const args = [where(e, b.where, ctx) + guards(b)];
    if (b.sort) args.push(`sort: ${q(b.sort.field)}, desc: ${b.sort.desc}`);
    if (b.limit) args.push(`limit: ${b.limit}`);
    const controls: string[] = [];
    if (!b.limit && !b.readonly) {
      const s = id("$search");
      out.push(`${s} = ""`);
      args.push(`search: ${s}`);
      controls.push(`Input(${q(s.slice(1))}, ${q(`Search ${lower(e)}…`)}, "text", null, ${s})`);
      const filters = visible
        .filter(
          (f) => f.type === "enum" && f.name !== b.by && !b.where.some((c) => c.field === f.name),
        )
        .slice(0, 2)
        .map((f) => {
          const v = id("$filter");
          out.push(`${v} = "*"`);
          controls.push(
            `Select(${q(v.slice(1))}, [SelectItem("*", ${q(`${f.label}: all`)}), ${f.options!.map((o) => `SelectItem(${q(o)}, ${q(label(o))})`).join(", ")}], null, null, ${v})`,
          );
          return `${f.name}: ${v}`;
        });
      if (filters.length) args.push(`filters: {${filters.join(", ")}}`);
      controls.push(`Button(${q(`New ${lower(e)}`)}, ${openNew(e, ctx)}, "primary")`);
    }
    const data = query(e.name, "list", args.join(", "), "{rows: []}");
    const bar = controls.length
      ? `Stack([${controls.join(", ")}], "row", "s", "center", "start", true), `
      : "";
    const empty = `TextContent(${q(`No ${lower(e)} records yet.`)}, "small")`;

    if (b.kind === "table") {
      const cols = visible.map(
        (f) =>
          `Col(${q(f.label)}, ${f.type === "enum" || f.type === "bool" ? `@Each(${data}.rows, "r", ${cell(f, "r")})` : `${data}.rows._.${f.name}${isNumber(f) ? `, "number"` : ""}`})`,
      );
      const buttons = rowButtons(b, e, "r");
      if (buttons.length)
        cols.push(
          `Col("", @Each(${data}.rows, "r", Stack([${buttons.join(", ")}], "row", "xs")), "action")`,
        );
      return def(
        "table",
        `Card([${bar}@Count(${data}.rows) > 0 ? Table([${cols.join(", ")}]) : ${empty}])`,
      );
    }
    const image = e.fields.find(
      (f) => f.type === "image" && (!b.fields.length || b.fields.includes(f.name)),
    );
    const [head, ...rest] = visible.filter((f) => f !== image && f.name !== b.by);
    const buttons = rowButtons(b, e, "r");
    const body = `Card([${[
      image && `r.${image.name} != "" ? ImageBlock(r.${image.name}) : null`,
      head
        ? `TextContent("" + r._.${head.name}, "large-heavy")`
        : `TextContent(r._label, "large-heavy")`,
      ...rest.map((f) =>
        f.type === "enum"
          ? cell(f, "r")
          : `TextContent(${q(`${f.label}: `)} + r._.${f.name}, "small")`,
      ),
      buttons.length && `Stack([${buttons.join(", ")}], "row", "xs", "start", "start", true)`,
    ]
      .filter(Boolean)
      .join(", ")}], ${b.kind === "board" ? `"card"` : `"sunk"`})`;
    if (b.kind === "board") {
      const f = e.fields.find((x) => x.name === b.by)!;
      const cols = f.options!.map(
        (o) =>
          `Card([TextContent(${q(label(o))}, "small-heavy"), Stack(@Each(@Filter(${data}.rows, ${q(f.name)}, "==", ${q(o)}), "r", ${body}), "column", "s")], "sunk")`,
      );
      return def(
        "board",
        `Stack([${bar}Stack([${cols.join(", ")}], "row", "m", "start", "start", true)])`,
      );
    }
    return def(
      "cards",
      `Stack([${bar}@Count(${data}.rows) > 0 ? Stack(@Each(${data}.rows, "r", ${body}), "row", "m", "stretch", "start", true) : ${empty}])`,
    );
  };

  /** What a filtered list shows: "Game: Easy, Solo", "Job: Finish < today". */
  const heading = (e: Entity, cs: Cond[]) => {
    const say = (c: Cond): string => {
      if (c.any) return c.any.map((g) => g.map(say).join(" + ")).join(" / ");
      const f = e.fields.find((x) => x.name === c.field);
      const v = [c.value].flat().map((x) => (f?.type === "enum" ? label(String(x)) : String(x)));
      if (c.value === "") return `${c.op === "==" ? "no" : "with"} ${f?.label ?? c.field}`;
      return c.op === "==" && f?.type !== "bool" && !(f && isNumber(f))
        ? v.join(" / ")
        : `${f?.label ?? c.field} ${{ "==": "=", "!=": "≠", ">=": "≥", "<=": "≤" }[c.op as string] ?? c.op} ${v.join(" / ")}`;
    };
    return `${e.label}: ${cs.map(say).join(", ")}`;
  };

  // ── Blocks ──
  const button = (b: Extract<Block, { kind: "button" }>, ctx: Ctx) => {
    const { kind, target } = b.action;
    const act =
      kind === "page"
        ? `@Set($page, ${q(target)})`
        : kind === "new"
          ? openNew(entity(target), ctx)
          : kind === "url" && SAFE_URL.test(target)
            ? `@OpenUrl(${q(target)})`
            : `@ToAssistant(${q(b.label)})`;
    return `Button(${q(b.label)}, ${act}, "primary")`;
  };
  const block = (b: Block, ctx: Ctx): string => {
    switch (b.kind) {
      case "text":
        return /^\s*([-*#>|]|\d+\.)|\n|\*\*|\]\(/.test(b.text)
          ? `MarkDownRenderer(${q(b.text)})`
          : `TextContent(${q(b.text)})`;
      case "note":
        return `Callout(${q(b.variant)}, ${q(b.title)}, ${q(b.text)})`;
      case "stat": {
        const names = b.aggs.map((a) => aggregate(a, ctx));
        const math = b.expr.replace(/\{(\d+)\}/g, (_, i) => `${names[+i]}.value`);
        const isMoney = (a: Agg) =>
          a.fn !== "count" &&
          entity(a.entity).fields.find((f) => f.name === a.field)?.type === "money";
        // Money divided by something else is still money; money by money is a ratio.
        const [over = [], under = []] = b.expr
          .split("/")
          .map((part) => [...part.matchAll(/\{(\d+)\}/g)].map((m) => b.aggs[+m[1]!]!));
        const money =
          over.length > 0 &&
          !b.prefix &&
          !b.suffix &&
          b.expr.split("/").length < 3 &&
          over.every(isMoney) &&
          !under.some(isMoney);
        const value = !names.length
          ? q(b.expr)
          : b.expr === "{0}" && !b.prefix && !b.suffix
            ? `${names[0]}.text`
            : `${q(b.prefix || (money ? "$" : ""))} + @Round(${math}, ${b.expr.includes("/") ? 1 : 2}) + ${q(b.suffix)}`;
        return `Card([TextContent(${q(b.label)}, "small"), TextContent(${value}, "large-heavy")], "sunk")`;
      }
      case "chart": {
        const d = aggregate(b.agg, ctx);
        const e = entity(b.agg.entity);
        const series = e.fields.find((f) => f.name === b.agg.field)?.label ?? e.label;
        const chart =
          b.shape === "pie"
            ? `PieChart(${d}.rows.label, ${d}.rows.value, "donut")`
            : `${{ bar: "BarChart", hbar: "HorizontalBarChart", line: "LineChart", area: "AreaChart" }[b.shape]}(${d}.rows.label, [Series(${q(series)}, ${d}.rows.value)])`;
        return `Card([CardHeader(${q(b.label)}), ${chart}])`;
      }
      case "table":
      case "cards":
      case "board":
      case "detail":
        return listing(b, ctx);
      case "button":
        return `Buttons([${button(b, ctx)}])`;
      case "widget": {
        const code = widgets[b.title];
        const soon = `Callout("info", ${q(b.title)}, "The interactive version is on its way.")`;
        if (code) {
          // It may show and change any record: its queries tell it about changes, and it reloads all.
          const data = app.entities.map((e) => query(e.name, "records", "", "[]"));
          return `Widget(${q(b.title)}, ${q(code)}, [${data.join(", ")}], Action([${refresh(app.entities.map((e) => e.name).join())}]))`;
        }
        const e = b.entities[0] && entity(b.entities[0]);
        return e
          ? `Stack([${soon}, ${listing({ kind: "table", entity: e.name, fields: [], where: [], readonly: false, actions: e.actions }, ctx)}])`
          : soon;
      }
      case "form": {
        const scope = id("form");
        const controls = formFields(scope, b.fields);
        out.push(`$${scope}__ok = false`);
        const save = def(
          "m",
          `Mutation("save", {entity: ${q(b.entity ?? `form:${b.title}`)}, id: "", values: ${values(scope, b.fields)}})`,
        );
        const steps = [
          `@Run(${save})`,
          `${b.entity ? refresh(b.entity) : ""}@Set($${scope}__ok, true)`,
          ...(b.entity ? reset(scope, b.fields) : []),
        ];
        return def(
          "form",
          `Card([CardHeader(${q(label(b.title))}), Callout("success", "Saved", "Your entry was saved.", $${scope}__ok), Form(${q(scope)}, Buttons([Button(${q(b.submit ?? (b.entity || /settings|profile|preferences/i.test(b.title) ? "Save" : "Send"))}, Action([${steps.join(", ")}]), "primary")]), [${controls}])])`,
        );
      }
      case "steps":
        return `Steps([${b.items.map((i) => `StepsItem(${q(i.title)}, ${q(i.text)})`).join(", ")}])`;
      case "faq":
        return `Accordion([${b.items.map((i, k) => `AccordionItem("faq${k}", ${q(i.title)}, [TextContent(${q(i.text)})])`).join(", ")}])`;
      case "row":
        return `Stack([${b.kids.map((k) => block(k, ctx)).join(", ")}], "row", "m", "stretch", "start", true)`;
      case "card":
        // Plain content gets a visible surface; records and charts bring their own.
        return `Card([${[...(b.title ? [`CardHeader(${q(b.title)})`] : []), ...layout(b.kids, ctx, !!b.title)].join(", ")}]${some(b.kids, (k) => !["text", "button", "note", "stat"].includes(k.kind)) ? "" : `, "sunk"`})`;
      case "tabs":
        return `Tabs([${b.kids.map((k, i) => `TabItem("tab${i}", ${q(("title" in k && k.title) || `Tab ${i + 1}`)}, [${layout("kids" in k ? k.kids : [k], ctx, "title" in k && !!k.title).join(", ")}])`).join(", ")}])`;
      case "tab":
        return `Stack([${layout(b.kids, ctx).join(", ")}])`;
    }
  };
  /** Neighbouring stats, charts, cards and buttons share a row, so the model never writes layout. */
  const layout = (blocks: Block[], ctx: Ctx, titled = false): string[] => {
    const res: string[] = [];
    for (let i = 0; i < blocks.length;) {
      const kind = blocks[i]!.kind;
      let j = i + 1;
      if (["stat", "chart", "card", "button"].includes(kind)) while (blocks[j]?.kind === kind) j++;
      const group = blocks.slice(i, j);
      const b = blocks[i]!;
      if (
        (b.kind === "table" || b.kind === "cards" || b.kind === "board") &&
        b.where.length &&
        blocks[i - 1]?.kind !== "text" &&
        !(titled && blocks.length === 1)
      )
        res.push(`TextContent(${q(heading(entity(b.entity), b.where))}, "small-heavy")`);
      if (kind === "button")
        res.push(
          `Buttons([${group.map((b) => button(b as Extract<Block, { kind: "button" }>, ctx)).join(", ")}])`,
        );
      else if (group.length === 1) res.push(block(group[0]!, ctx));
      else
        res.push(
          `Stack([${group.map((b) => block(b, ctx)).join(", ")}], "row", "m", "stretch", "start", true)`,
        );
      i = j;
    }
    return res;
  };

  // ── Program ──
  const pages = app.pages.map((p) => {
    n = 0;
    scope = `_${[...p.name].reduce((h, c) => (Math.imul(h, 31) + c.codePointAt(0)!) >>> 0, 7).toString(36)}`;
    const ctx: Ctx = { selected: new Map() };
    const guarded = new Map<string, Listing>();
    some(
      p.blocks,
      (b) => (b.kind === "detail" && !guarded.has(b.entity) && guarded.set(b.entity, b), false),
    );
    for (const [e, b] of guarded) {
      out.push(`$${e}__sel = ""`);
      ctx.selected.set(
        e,
        query(e, "get", `id: $${e}__sel${guards(b)}`, `{id: "", _: {}, _can: {}, _label: ""}`),
      );
    }
    const titled = p.blocks[0]?.kind === "text" && p.blocks[0].text.startsWith("#");
    const body = def(
      "page",
      `Stack([${[...(titled ? [] : [`TextContent(${q(p.name)}, "large-heavy")`]), ...layout(p.blocks, ctx)].join(", ")}], "column", "l")`,
    );
    // A detail page is reached by opening a record, if another page lists that record type.
    const reached = [...guarded.keys()].some((e) =>
      app.pages.some(
        (o) =>
          o !== p && some(o.blocks, (b) => b.kind !== "detail" && "actions" in b && b.entity === e),
      ),
    );
    return { name: p.name, body, nav: !guarded.size || !reached };
  });
  scope = "";
  const popups = dialogs();
  const nav = pages.filter((p) => p.nav);
  const program = [
    `root = Stack([header, ${[...pages.map((p) => `$page == ${q(p.name)} ? ${p.body} : null`), ...popups].join(", ")}], "column", "l")`,
    `$page = ${q((nav[0] ?? pages[0])?.name ?? "")}`,
    `header = Stack([TextContent(${q(app.title)}, "large-heavy")${nav.length > 1 ? `, Buttons([${nav.map((p) => `Button(${q(p.name)}, @Set($page, ${q(p.name)}), $page == ${q(p.name)} ? "primary" : "tertiary", "normal", "small")`).join(", ")}])` : ""}], "row", "l", "center", "start", true)`,
    // Two pages may show details of the same record type; its selection is declared once.
    ...new Set(out),
  ];
  // A write to X also changes everything that shows or calculates with X through a link.
  const affected = (e: string, seen = new Set<string>()): Set<string> => {
    if (seen.has(e)) return seen;
    seen.add(e);
    app.entities
      .filter((x) =>
        x.fields.some(
          (f) => f.ref === e || f.formula?.split(/[^\w.]/).some((p) => p.split(".")[1] === e),
        ),
      )
      .forEach((x) => affected(x.name, seen));
    return seen;
  };
  return program.join("\n").replace(/\u0001([^\u0002]*)\u0002/g, (_, e: string) => {
    const hit = new Set(e.split(",").flatMap((x) => [...affected(x)]));
    return queries
      .filter((x) => hit.has(x.entity))
      .map((x) => `@Run(${x.name}), `)
      .join("");
  });
}
