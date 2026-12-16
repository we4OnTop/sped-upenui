import { describe, expect, it } from "vitest";
import * as z from "zod/v4";
import {
  action,
  createLibrary,
  createParser,
  createStore,
  createStreamingParser,
  defineComponent,
  evaluateRoot,
  generatePrompt,
  mergeStatements,
  type ParseResult,
} from "../../index";
import { dataSources } from "../data-sources";

const component = (name: string, props: z.ZodObject<any>) =>
  defineComponent({ name, description: name, props, component: null });

const Text = component("Text", z.object({ text: z.string(), size: z.string().optional() }));
const Button = component("Button", z.object({ label: z.string(), action: action().optional() }));
const Stack = component(
  "Stack",
  z.object({ children: z.array(z.any()), gap: z.string().optional() }),
);
const Card = component("Card", z.object({ children: z.array(z.any()) }));
const library = createLibrary({ components: [Stack, Card, Text, Button], root: "Stack" });
const schema = library.toJSONSchema();

const parse = (text: string) => createParser(schema, "Stack").parse(text);

/** The rendered tree as nested `[type, ...values]`, for a given state. */
function render(result: ParseResult, state: Record<string, unknown> = {}): unknown {
  const store = createStore();
  store.initialize(result.stateDeclarations, state);
  const ctx = { getState: (n: string) => store.get(n) ?? null, resolveRef: () => null };
  const show = (v: any): unknown => {
    if (Array.isArray(v)) return v.map(show);
    if (v?.type === "element") return [v.typeName, ...Object.values(v.props).map(show)];
    return v;
  };
  return show(evaluateRoot(result, { ctx, library, store }));
}
const codes = (result: ParseResult) => result.meta.errors.map((e) => `${e.code}:${e.component}`);

describe("templates", () => {
  it("renders the same tree as the program written out", () => {
    const short = parse(`root = Stack([Kpi("MRR", "$4"), Kpi("ARR", "$48")])
Kpi(label, value) = Card([Text(label, "small"), Text(value, "large")])`);
    const long = parse(`root = Stack([a, b])
a = Card([Text("MRR", "small"), Text("$4", "large")])
b = Card([Text("ARR", "small"), Text("$48", "large")])`);
    expect(short.meta.errors).toEqual([]);
    expect(short.meta.orphaned).toEqual([]);
    expect(render(short)).toEqual(render(long));
  });

  it("takes components, actions, state and other templates as arguments", () => {
    const result = parse(`root = Stack([Box(Text($name)), Box(Row("Save", @Set($name, "x")))])
Box(child) = Card([child])
Row(label, act) = Button(label, act)
$name = "Ada"`);
    expect(codes(result)).toEqual([]);
    expect(render(result)).toEqual([
      "Stack",
      [
        ["Card", [["Text", "Ada"]]],
        ["Card", [["Button", "Save", { steps: [expect.objectContaining({ target: "$name" })] }]]],
      ],
    ]);
  });

  it("validates each call, and names the statement that wrote it", () => {
    const result = parse(`root = Stack([bad])
bad = Line(5, "extra")
Line(text) = Text(text)`);
    expect(result.meta.errors.map((e) => [e.code, e.statementId])).toEqual([
      ["type-mismatch", "bad"],
      ["excess-args", "bad"],
    ]);
  });

  it("keeps loop variables of the body and of the call apart", () => {
    const result = parse(`rows = [{n: "a", tags: ["x", "y"]}, {n: "b", tags: ["z"]}]
root = Stack([@Each(rows, "r", Tags(r.tags, r.n))])
Tags(list, owner) = Card(@Each(list, "r", Text(owner + r)))`);
    expect(render(result)).toEqual([
      "Stack",
      [
        [
          [
            "Card",
            [
              ["Text", "ax"],
              ["Text", "ay"],
            ],
          ],
          ["Card", [["Text", "bz"]]],
        ],
      ],
    ]);
  });

  it("reads statements from the body even when a loop around the call binds the name", () => {
    const result = parse(`title = "outer"
root = Stack([@Each(["i"], "title", Line(title))])
Line(x) = Text(x + title)`);
    expect(render(result)).toEqual(["Stack", [[["Text", "iouter"]]]]);
  });

  it("wraps the library component of the same name, also when nested in its own argument", () => {
    const result = parse(`root = Stack([Card(Card(Text("in")))])
Card(x) = Card([x, Text("!")])`);
    expect(codes(result)).toEqual([]);
    const inner = [
      "Card",
      [
        ["Text", "in"],
        ["Text", "!"],
      ],
    ];
    expect(render(result)).toEqual(["Stack", [["Card", [inner, ["Text", "!"]]]]]);
  });

  it("reports recursion and runaway growth instead of hanging", () => {
    const self = parse(`root = Stack([A("x"), Text("ok")])
A(x) = Card([B(x)])
B(x) = A(x)`);
    expect(codes(self)).toContain("template-recursion:A");
    expect(render(self)).toMatchObject([
      "Stack",
      [
        ["Card", expect.anything()],
        ["Text", "ok"],
      ],
    ]);

    const levels = Array.from(
      { length: 40 },
      (_, i) => `T${i}(x) = Card([T${i + 1}(x), T${i + 1}(x)])`,
    );
    const big = parse(`root = Stack([T0("x")])\n${levels.join("\n")}\nT40(x) = Text(x)`);
    expect(codes(big)).toContain("template-recursion:" + big.meta.errors[0]!.component);
  });

  it("reports an unused template as an orphan", () => {
    expect(parse(`root = Stack([])\nKpi(x) = Text(x)`).meta.orphaned).toEqual(["Kpi"]);
  });

  it("can hold a query, named by the statement that calls it", () => {
    const result = parse(`root = Stack([Text(orders.rows)])
orders = List("orders")
List(tool) = Query("list_" + tool, {}, {rows: []})`);
    expect(result.queryStatements.map((q) => q.statementId)).toEqual(["orders"]);
  });

  it("is kept by an edit that leaves it alone, and removed with its last use", () => {
    const app = `root = Stack([Kpi("a"), Text("b")])\nKpi(x) = Card([label])\nlabel = Text("l")`;
    expect(mergeStatements(app, `root = Stack([Kpi("c")])`)).toContain("Kpi(x) = Card([label])");
    expect(mergeStatements(app, `root = Stack([Text("b")])`)).toBe(`root = Stack([Text("b")])`);
  });

  it("is recognized in a fence", () => {
    const result = parse(
      'Here:\n```openui\nKpi(x) = Text(x)\nroot = Stack([Kpi("a")])\n```\nDone = ok',
    );
    expect(render(result)).toEqual(["Stack", [["Text", "a"]]]);
  });
});

const APP = `root = Stack([Nav("Home", home), Nav("Orders", list), @Outlet(home)])
Nav(label, to) = Button(label, @Go(to))
home = Text("Welcome")
list = Card([@Each(orders.rows, "o", Button(o.id, @Go(detail, {id: o.id})))])
detail = Card([Text(order.name), Button("Back", @Back())])
orders = Query("list_orders", {}, {rows: []})
order = Query("get_order", {id: $id}, {name: ""})
user = Query("me", {}, {name: ""})`;

describe("screens", () => {
  it("starts with the outlet's screen and shows the one $screen names", () => {
    const result = parse(APP);
    expect(codes(result)).toEqual([]);
    expect(result.meta).toMatchObject({ orphaned: [], unresolved: [] });
    expect(result.screens).toEqual({
      home: "home",
      names: ["home", "list", "detail"],
      outlet: true,
    });
    expect(result.stateDeclarations).toEqual({ $screen: "home", $id: null });
    const shown = (state?: Record<string, unknown>) => (render(result, state) as any)[1][2];
    expect(shown()).toEqual(["Text", "Welcome"]);
    expect(shown({ $screen: "detail" })[0]).toBe("Card");
    expect(shown({ $screen: "nowhere" })).toEqual(["Text", "Welcome"]);
  });

  it("replaces the whole page without an outlet", () => {
    const result = parse(`root = Stack([Button("Open", @Go(detail))])
detail = Card([Button("Home", @Go(root))])`);
    expect(codes(result)).toEqual([]);
    expect(result.screens).toEqual({ home: "root", names: ["root", "detail"], outlet: false });
    expect((render(result) as any)[0]).toBe("Stack");
    expect((render(result, { $screen: "detail" }) as any)[0]).toBe("Card");
  });

  it("lists the screens that read a query; one nothing or the page reads runs on load", () => {
    const readers = (text: string) =>
      Object.fromEntries(parse(text).queryStatements.map((q) => [q.statementId, q.screens]));
    expect(readers(APP)).toEqual({ orders: ["list"], order: ["detail"], user: undefined });
    expect(readers(APP.replace("root = Stack([", "root = Stack([Text(orders.n), "))).toMatchObject({
      orders: undefined,
    });
  });

  it("compares $screen with a screen by name, without reading the screen's queries", () => {
    const result = parse(`root = Stack([Tab("A", a), Tab("B", b), @Outlet(a)])
Tab(label, to) = Button($screen == to ? "[" + label + "]" : label, @Go(to))
a = Text(items.n)
b = Text("b")
items = Query("items", {}, {n: ""})`);
    const labels = (state?: Record<string, unknown>) =>
      (render(result, state) as any)[1].slice(0, 2).map((button: any) => button[1]);
    expect(labels()).toEqual(["[A]", "B"]);
    expect(labels({ $screen: "b" })).toEqual(["A", "[B]"]);
    expect(result.queryStatements[0]!.screens).toEqual(["a"]);
    expect(dataSources(result)!.components["root.0"]!.queries).toEqual([]);
  });

  it("does not count refreshing a query as reading it", () => {
    const result = parse(`root = Stack([@Outlet(list)])
list = Stack([Text(items.n), Button("New", @Go(add))])
add = Button("Save", Action([@Run(save), @Run(items), @Back()]))
save = Mutation("save", {})
items = Query("items", {}, {n: ""})`);
    expect(result.queryStatements[0]!.screens).toEqual(["list"]);
  });

  it("validates components inside every screen", () => {
    const result = parse(`root = Stack([Button("x", @Go(b)), @Outlet(a)])
a = Text("ok")
b = Card([Text(5), Nope()])`);
    expect(codes(result).sort()).toEqual(["type-mismatch:Text", "unknown-component:Nope"]);
  });

  it("reports a screen that does not exist, and drops only that action", () => {
    const result = parse(`root = Stack([Button("x", @Go(gone)), @Outlet(home)])\nhome = Text("h")`);
    expect(codes(result)).toEqual(["unknown-screen:gone"]);
    expect(render(result)).toEqual([
      "Stack",
      [
        ["Button", "x", { steps: [] }],
        ["Text", "h"],
      ],
    ]);
  });

  it("says so when the name belongs to a Query", () => {
    const result = parse(`root = Stack([@Outlet(home), Button("x", @Go(items))])
home = Text(items.n)
items = Query("items", {}, {n: ""})`);
    expect(codes(result)).toEqual(["unknown-screen:items"]);
    expect(result.meta.errors[0]!.message).toContain('"items" is a Query');
  });

  it("renders nothing for an outlet inside a screen", () => {
    const names = Array.from({ length: 12 }, (_, i) => `s${i}`);
    const screens = names.map(
      (n) => `${n} = Stack([@Outlet(s0), ${names.map((m) => `Button("x", @Go(${m}))`)}])`,
    );
    const result = parse(`root = Stack([@Outlet(s0)])\n${screens.join("\n")}`);
    expect(result.screens!.names).toHaveLength(12);
    expect(render(result)).toBeTruthy();
  });

  it("leaves a program that only uses $screen alone", () => {
    const result = parse(`root = Stack([Text($screen)])\n$screen = "a"`);
    expect(result.screens).toBeUndefined();
    expect(result.root).not.toBeNull();
  });

  it("shows screens to the data source view", () => {
    const sources = dataSources(parse(APP))!;
    expect(sources.components["detail"]!.queries).toEqual(["order"]);
  });
});

describe("streaming an app", () => {
  it("equals a batch parse at every chunk size, and never throws", () => {
    const strip = ({ ...result }: ParseResult) => JSON.parse(JSON.stringify(result));
    for (const size of [1, 2, 3, 7, 40]) {
      const parser = createStreamingParser(schema, "Stack");
      for (let i = 0; i < APP.length; i += size) {
        const partial = parser.push(APP.slice(i, i + size));
        expect(() => render(partial)).not.toThrow();
        // `$i` of `$id`, also inside a template
        expect(Object.keys(partial.stateDeclarations)).not.toContain("$i");
      }
      expect(strip(parser.getResult(true))).toEqual(strip(parse(APP)));
    }
  });

  it("does not declare a growing $name of a template its callers use", () => {
    const text = `root = Stack([Line("a")])\nLine(x) = Text(x + $dishes)`;
    const parser = createStreamingParser(schema, "Stack");
    const seen = new Set<string>();
    for (const c of text) {
      Object.keys(parser.push(c).stateDeclarations).forEach((name) => seen.add(name));
    }
    expect([...seen]).toEqual(["$dishes"]);
  });
});

describe("names with letters of other scripts", () => {
  it("reads them whole: as key, statement, state, template and member", () => {
    const result = parse(`root = Stack([Text({priorität: $größe}.priorität), Über("a"), straße])
$größe = "hoch"
straße = Text("s")
Über(x) = Text("ü" + x)`);
    expect(codes(result)).toEqual([]);
    expect(result.meta.unresolved).toEqual([]);
    expect(Object.keys(result.stateDeclarations)).toEqual(["$größe"]);
    expect(JSON.stringify(render(result))).toContain('["Text","s"]');
    expect(JSON.stringify(render(result))).toContain('["Text","üa"]');
  });

  it("still skips what is no letter", () => {
    expect(codes(parse(`root = Stack([Text("a") 🙂])`))).toEqual([]);
  });
});

describe("the prompt of an application library", () => {
  const spec = { root: "Shell", components: { Shell: { signature: "Shell(content: any)" } } };
  const options = { appMode: true, toolCalls: true };

  it("shows the library's own examples, not calls to components it lacks", () => {
    const prompt = generatePrompt({ ...spec, ...options, examples: ["root = Shell(@Outlet(a))"] });
    expect(prompt).toContain("root = Shell(@Outlet(a))");
    expect(prompt).toContain("@Back()");
    expect(prompt).not.toMatch(/TextContent|FormControl|SelectItem|contactForm/);
  });

  it("keeps the built-in examples for a library without its own", () => {
    expect(generatePrompt({ ...spec, ...options })).toContain("an application with two screens");
  });
});
