// Screens at runtime: navigation, history, and which queries run. Views share this runtime.
import { describe, expect, it, vi } from "vitest";
import * as z from "zod/v4";
import { createLibrary, defineComponent, type ElementNode } from "../../../index";
import { action } from "../../../parser/builtins";
import { createHeadlessRenderer } from "./headless";

const component = (name: string, props: z.ZodObject<any>) =>
  defineComponent({ name, description: name, props, component: null });
const library = createLibrary({
  components: [
    component("Text", z.object({ text: z.any() })),
    component("Button", z.object({ label: z.string(), action: action().optional() })),
    component("Stack", z.object({ children: z.array(z.any()) })),
  ],
  root: "Stack",
});

const APP = `root = Stack([Text(me.name), @Outlet(list)])
list = Stack([@Each(orders.rows, "o", Button(o.id, @Go(detail, {id: o.id}))), Button("New", @Go(add))])
detail = Stack([Text(order.name), Button("Next", @Go(detail, {id: order.next})), Button("Back", @Back())])
add = Stack([Button("Save", Action([@Run(save), @Run(orders), @Back()]))])
me = Query("me", {}, {name: "-"})
orders = Query("orders", {}, {rows: []})
order = Query("order", {id: $id}, {name: "-"})
save = Mutation("save", {})`;

function start(response = APP, initialState?: Record<string, unknown>) {
  const calls: string[] = [];
  let count = 1;
  const states: Record<string, unknown>[] = [];
  const renderer = createHeadlessRenderer({
    onStateUpdate: (state) => void states.push(state),
    onError: () => {},
  });
  const tool = (name: string, result: (args: any) => unknown) => async (args: any) => {
    calls.push(args.id === undefined ? name : `${name}:${args.id}`);
    return result(args);
  };
  renderer.update({
    response,
    isStreaming: false,
    library,
    initialState,
    toolProvider: {
      me: tool("me", () => ({ name: "Ada" })),
      orders: tool("orders", () => ({
        rows: Array.from({ length: count }, (_, i) => ({ id: `A${i + 1}` })),
      })),
      order: tool("order", ({ id }) => ({ name: `Order ${id}`, next: "B" })),
      save: tool("save", () => void count++),
    },
  });
  const settle = async () => {
    for (let i = 0; i < 12; i++) {
      await Promise.resolve();
      await renderer.settled();
    }
  };
  const all = (node: unknown): ElementNode[] => {
    if (Array.isArray(node)) return node.flatMap(all);
    const el = node as ElementNode | null;
    if (el?.type !== "element") return [];
    return [el, ...Object.values(el.props).flatMap(all)];
  };
  const find = (type: string) => all(renderer.tree()!.root).filter((el) => el.typeName === type);
  return {
    renderer,
    calls,
    states,
    settle,
    texts: () => find("Text").map((el) => el.props["text"]),
    buttons: () => find("Button").map((el) => el.props["label"]),
    async click(label: string) {
      const button = find("Button").find((el) => el.props["label"] === label)!;
      await renderer.view()!.triggerAction(label, undefined, button.props["action"] as never);
      await settle();
    },
  };
}

describe("screens", () => {
  it("runs a query when its screen opens, and keeps the result when it closes", async () => {
    const app = start();
    await app.settle();
    expect(app.calls).toEqual(["me", "orders"]);

    await app.click("A1");
    expect(app.texts()).toEqual(["Ada", "Order A1"]);
    expect(app.calls).toEqual(["me", "orders", "order:A1"]);

    // Back resets $id, which must not fetch order:null
    await app.click("Back");
    expect(app.buttons()).toEqual(["A1", "New"]);
    expect(app.calls).toEqual(["me", "orders", "order:A1"]);

    await app.click("A1");
    expect(app.texts()).toEqual(["Ada", "Order A1"]);
    expect(app.calls).toEqual(["me", "orders", "order:A1"]);
  });

  it("goes back through a screen opened twice with other params", async () => {
    const app = start();
    await app.settle();
    await app.click("A1");
    await app.click("Next");
    expect(app.texts()).toEqual(["Ada", "Order B"]);
    await app.click("Back");
    expect(app.texts()).toEqual(["Ada", "Order A1"]);
    await app.click("Back");
    expect(app.buttons()).toEqual(["A1", "New"]);
  });

  it("refreshes another screen's query after a mutation", async () => {
    const app = start();
    await app.settle();
    await app.click("New");
    expect(app.buttons()).toEqual(["Save"]);
    await app.click("Save");
    expect(app.calls).toEqual(["me", "orders", "save", "orders", "me"]);
    expect(app.buttons()).toEqual(["A1", "A2", "New"]);
  });

  it("loads what a screen reads anew when it opens after a mutation", async () => {
    const app = start(`root = Stack([Text(me.name), @Outlet(list)])
list = Stack([Text(@Count(orders.rows)), Button("New", @Go(add))])
add = Stack([Button("Save", Action([@Run(save)])), Button("Save and close", Action([@Run(save), @Back()])), Button("Back", @Back())])
me = Query("me", {}, {name: "-"})
orders = Query("orders", {}, {rows: []})
save = Mutation("save", {})`);
    await app.settle();
    await app.click("New");
    await app.click("Back");
    expect(app.calls).toEqual(["me", "orders"]);

    // Also what the page around the screen reads
    await app.click("New");
    await app.click("Save and close");
    expect(app.texts()).toEqual(["Ada", 2]);
    expect(app.calls).toEqual(["me", "orders", "save", "me", "orders"]);

    // Nothing runs while the screen stays open, and each query runs once afterwards
    await app.click("New");
    await app.click("Save");
    expect(app.calls.slice(5)).toEqual(["save"]);
    await app.click("Back");
    await app.click("New");
    await app.click("Back");
    expect(app.calls.slice(5)).toEqual(["save", "me", "orders"]);
  });

  it("drops the message of a failed mutation with the next action", async () => {
    const app = start(`$open = true
root = Stack([Text(fail.status), Button("Try", @Run(fail)), Button("Other", @Set($open, false))])
fail = Mutation("gone", {})`);
    await app.settle();
    await app.click("Try");
    expect(app.texts()).toEqual(["error"]);
    await app.click("Other");
    expect(app.texts()).toEqual(["idle"]);
  });

  it("joins a computed number into text without rounding noise", async () => {
    const app = start(`root = Stack([Text("Sum: " + (0.1 + 0.2)), Text(1145.6799999999998 + " EUR"), Text("" + 12 + null)])`);
    await app.settle();
    expect(app.texts()).toEqual(["Sum: 0.3", "1145.68 EUR", "12"]);
  });

  it("restores the screen and its history from saved state", async () => {
    const first = start();
    await first.settle();
    await first.click("A1");
    const saved = JSON.parse(JSON.stringify(first.states.at(-1)));
    expect(saved).toMatchObject({ $screen: "detail", $id: "A1" });

    const second = start(APP, saved);
    await second.settle();
    expect(second.texts()).toEqual(["Ada", "Order A1"]);
    expect(second.calls.sort()).toEqual(["me", "order:A1"]);
    await second.click("Back");
    expect(second.buttons()).toEqual(["A1", "New"]);
  });

  it("goes home from a restored screen without a history", async () => {
    const app = start(APP, { $screen: "detail", $id: "A1" });
    await app.settle();
    await app.click("Back");
    expect(app.buttons()).toEqual(["A1", "New"]);
  });

  it("reads params from a mutation that ran in the same action", async () => {
    const app = start(`root = Stack([@Outlet(a)])
a = Button("Go", Action([@Run(make), @Go(b, {id: make.data.name})]))
b = Text($id)
make = Mutation("me", {})`);
    await app.settle();
    await app.click("Go");
    expect(app.texts()).toEqual(["Ada"]);
  });

  it("stops refreshing a query while its screen is closed", async () => {
    vi.useFakeTimers();
    try {
      const app = start(`root = Stack([@Outlet(live)])
live = Stack([Text(me.name), Button("Away", @Go(other))])
other = Button("Back", @Back())
me = Query("me", {}, {name: "-"}, 10)`);
      await app.settle();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(app.calls).toHaveLength(2);
      await app.click("Away");
      await vi.advanceTimersByTimeAsync(60_000);
      expect(app.calls).toHaveLength(2);
      await app.click("Back");
      await vi.advanceTimersByTimeAsync(10_000);
      expect(app.calls).toHaveLength(3);
      app.renderer.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps a record whose field is called value whole", async () => {
    const app = start(
      `root = Stack([Text($draft.name + " " + $draft.value), @Outlet(a)])
a = Text("a")`,
      { $draft: { name: "Price", value: 5 } },
    );
    await app.settle();
    expect(app.texts()).toEqual(["Price 5", "a"]);
  });
});
