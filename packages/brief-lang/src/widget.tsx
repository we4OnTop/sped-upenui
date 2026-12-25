/** Runs generated widget code in a sandboxed frame that can reach the app's records and nothing else. */
import { defineComponent, useTriggerAction } from "@openuidev/react-lang";
import { useEffect, useRef, useState } from "react";
import { z } from "zod/v4";
import { page, trial } from "./frame";
import type { App } from "./parse";
import { createStore } from "./store";

type Tools = Record<string, (args: Record<string, unknown>) => Promise<unknown>>;
type Message = { id?: number; call?: string; args?: unknown[]; height?: number; error?: string };

/** The window the widget runs in; see `page`. */
const inside = (frame: HTMLIFrameElement | null) =>
  frame?.contentWindow?.length ? frame.contentWindow[0] : undefined;

/** Answers one frame's calls. Returns a function that stops listening. */
function serve(
  frame: HTMLIFrameElement,
  tools: Tools,
  on: { height?: (h: number) => void; error?: (message: string) => void; write?: () => void },
) {
  // A widget may save many records in a row.
  let soon: ReturnType<typeof setTimeout>;
  const written = () => {
    clearTimeout(soon);
    soon = setTimeout(() => on.write?.(), 30);
  };
  const listen = async (event: MessageEvent) => {
    if (event.source !== inside(frame)) return;
    const { id, call, args = [], height, error } = (event.data ?? {}) as Message;
    if (typeof height === "number") on.height?.(height);
    if (typeof error === "string") on.error?.(error);
    if (!call) return;
    const reply = (m: object) => inside(frame)?.postMessage({ id, ...m }, "*");
    try {
      const entity = String(args[0]);
      if (call === "records") reply({ value: await tools["records"]!({ entity }) });
      else if (call === "save") {
        const { id: row = "", ...values } = (args[1] ?? {}) as Record<string, unknown>;
        const res = (await tools["save"]!({ entity, id: row ?? "", values })) as { id: string };
        reply({ value: res.id });
        written();
      } else if (call === "remove") {
        await tools["remove"]!({ entity, id: args[1] });
        reply({});
        written();
      }
    } catch (e) {
      reply({ error: e instanceof Error ? e.message : String(e) });
    }
  };
  addEventListener("message", listen);
  return () => removeEventListener("message", listen);
}

const Props = z.object({
  title: z.string(),
  html: z.string(),
  /** Query results; a new value means that records changed. */
  data: z.any(),
  /** Reloads what the rest of the app shows. */
  reload: z.any(),
});

/** Add the result to the component library that renders compiled apps. */
export const createWidget = (tools: Tools) =>
  defineComponent({
    name: "Widget",
    props: Props,
    description: "Interactive part, programmed separately.",
    component: function Widget({ props }: { props: z.infer<typeof Props> }) {
      const frame = useRef<HTMLIFrameElement>(null);
      const [height, setHeight] = useState(240);
      const trigger = useTriggerAction();
      const reload = useRef(() => {});
      reload.current = () => void trigger(props.title, undefined, props.reload);
      useEffect(
        () =>
          serve(frame.current!, tools, {
            height: (h) => setHeight(Math.min(4000, Math.max(80, h))),
            write: () => reload.current(),
            error: (message) => console.error(`Widget "${props.title}": ${message}`),
          }),
        [props.title],
      );
      useEffect(() => {
        inside(frame.current)?.postMessage({ changed: true }, "*");
      }, [props.data]);
      return (
        <iframe
          ref={frame}
          title={props.title}
          sandbox="allow-scripts"
          srcDoc={page(props.html)}
          style={{ width: "100%", height, border: 0 }}
        />
      );
    },
  });

const PRESS = `;addEventListener("load", () => setTimeout(async () => {
  if (!document.body.innerText.trim() && !document.querySelector("canvas,svg,input,button")) return parent.parent.postMessage({ error: "it shows nothing" }, "*");
  for (let i = 0; i < 25; i++) {
    const all = [...document.querySelectorAll("button:not(:disabled)")];
    if (!all.length) break;
    all[(i * 7) % all.length].click();
    await new Promise((r) => setTimeout(r, 20));
  }
  parent.parent.postMessage({ call: "done" }, "*");
}, 300))`;

/** Runs a page out of sight on a copy of the sample data until it reports that it is done. */
function tryOut(html: string, extra: string, app: App): Promise<string | undefined> {
  return new Promise((done) => {
    const frame = document.createElement("iframe");
    frame.sandbox.add("allow-scripts");
    // Inside the window: browsers slow down frames that are scrolled away.
    frame.style.cssText =
      "position:fixed;left:0;top:0;width:900px;height:3000px;opacity:0;pointer-events:none;z-index:-1";
    // Not `inert`: that would also hide the elements from `elementFromPoint`, which dragging needs.
    frame.tabIndex = -1;
    frame.ariaHidden = "true";
    let problem: string | undefined;
    const finish = (p = problem) => {
      clearTimeout(timer);
      stop();
      removeEventListener("message", ended);
      frame.remove();
      done(p);
    };
    const stop = serve(frame, createStore(app), {
      error: (e) => (problem ??= e),
      write: () => inside(frame)?.postMessage({ changed: true }, "*"),
    });
    const ended = (e: MessageEvent) => {
      if (e.source === inside(frame) && (e.data?.call === "done" || problem)) finish();
    };
    addEventListener("message", ended);
    const timer = setTimeout(() => finish(problem ?? "it hangs"), 15000);
    // It must not take the focus from the person who is using the app.
    frame.srcdoc = page(html, `;HTMLElement.prototype.focus = () => {};${extra}`);
    document.body.append(frame);
  });
}

/**
 * Loads a widget and presses its buttons, then runs `tests` (see TEST_PROMPT), each in a page of its own.
 * Returns what went wrong, one line per problem.
 */
export async function checkWidget(
  html: string,
  app: App,
  tests?: string,
): Promise<string | undefined> {
  const problem = await tryOut(html, PRESS, app);
  if (problem || !tests) return problem;
  const count = Math.min(15, tests.match(/^\s*test\s*\(/gm)?.length ?? 0);
  const all: (string | undefined)[] = [];
  // A few at a time, so that the app stays quick.
  while (all.length < count)
    all.push(
      ...(await Promise.all([0, 1, 2].map((i) => tryOut(html, trial(tests, all.length + i), app)))),
    );
  return all.flatMap((p) => (p ? [p.replace(/\s+/g, " ")] : [])).join("\n") || undefined;
}
