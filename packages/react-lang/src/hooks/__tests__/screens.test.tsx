// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as z from "zod/v4";
import { action, createLibrary, defineComponent, Renderer, useTriggerAction } from "../../index";

const Text = defineComponent({
  name: "Text",
  description: "",
  props: z.object({ text: z.any() }),
  component: ({ props }) => <p>{String(props.text ?? "")}</p>,
});
const Button = defineComponent({
  name: "Button",
  description: "",
  props: z.object({ label: z.string(), action: action().optional() }),
  component: ({ props }) => {
    const trigger = useTriggerAction();
    return (
      <button onClick={() => void trigger(props.label, undefined, props.action as never)}>
        {props.label}
      </button>
    );
  },
});
/** Holds local state, as an uncontrolled tab or input does. */
const Counter = defineComponent({
  name: "Counter",
  description: "",
  props: z.object({}),
  component: () => {
    const [n, setN] = useState(0);
    return <i onClick={() => setN(n + 1)}>{n}</i>;
  },
});
const Stack = defineComponent({
  name: "Stack",
  description: "",
  props: z.object({ children: z.array(z.any()) }),
  component: ({ props, renderNode }) => <div>{renderNode(props.children)}</div>,
});
const library = createLibrary({ components: [Stack, Text, Button, Counter], root: "Stack" });

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const click = (label: string) =>
  act(async () => {
    [...host.querySelectorAll("button")].find((b) => b.textContent === label)!.click();
  });
const texts = () => [...host.querySelectorAll("p")].map((p) => p.textContent);

it("navigates, runs each screen's query when it opens, and goes back", async () => {
  const order = vi.fn(async ({ id }: any) => ({ name: `Order ${id}` }));
  const onError = vi.fn();
  await act(async () =>
    root.render(
      <Renderer
        library={library}
        onError={onError}
        toolProvider={{ orders: async () => ({ rows: [{ id: "A1" }] }), order }}
        response={`root = Stack([Text("Shop"), @Outlet(list)])
list = Stack([@Each(orders.rows, "o", Button(o.id, @Go(detail, {id: o.id})))])
detail = Stack([Text(order.name), Button("Back", @Back())])
orders = Query("orders", {}, {rows: []})
order = Query("order", {id: $id}, {name: "..."})`}
      />,
    ),
  );
  expect(order).not.toHaveBeenCalled();
  await click("A1");
  expect(texts()).toEqual(["Shop", "Order A1"]);
  await click("Back");
  expect(texts()).toEqual(["Shop"]);
  expect(order.mock.calls).toEqual([[{ id: "A1" }]]);
  expect(onError.mock.calls.flat(2)).toEqual([]);
});

it.each([
  ["inside an outlet", "root = Stack([@Outlet(a)])\na = "],
  ["as the whole page", "root = "],
])("gives each screen its own local state, %s", async (_, start) => {
  const home = start.startsWith("root = Stack") ? "a" : "root";
  await act(async () =>
    root.render(
      <Renderer
        library={library}
        response={`${start}Stack([Counter(), Button("b", @Go(b))])
b = Stack([Counter(), Button("a", @Go(${home}))])`}
      />,
    ),
  );
  await act(async () => host.querySelector("i")!.click());
  expect(host.querySelector("i")!.textContent).toBe("1");
  await click("b");
  expect(host.querySelector("i")!.textContent).toBe("0");
});
