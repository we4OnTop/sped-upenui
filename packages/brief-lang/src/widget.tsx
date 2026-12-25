/** Runs generated widget code in a sandboxed frame that can reach the app's records and nothing else. */
import { defineComponent, useTriggerAction } from "@openuidev/react-lang";
import { useEffect, useRef, useState } from "react";
import { z } from "zod/v4";
import { page } from "./frame";
import type { App } from "./parse";
import { createStore } from "./store";

type Tools = Record<string, (args: Record<string, unknown>) => Promise<unknown>>;
type Message = { id?: number; call?: string; args?: unknown[]; height?: number; error?: string };

/** Answers one frame's calls. Returns a function that stops listening. */
function serve(
  frame: HTMLIFrameElement,
  tools: Tools,
  on: { height?: (h: number) => void; error?: (message: string) => void; write?: () => void },
) {
  const listen = async (event: MessageEvent) => {
    if (event.source !== frame.contentWindow) return;
    const { id, call, args = [], height, error } = (event.data ?? {}) as Message;
    if (typeof height === "number") on.height?.(height);
    if (typeof error === "string") on.error?.(error);
    if (!call) return;
    const reply = (m: object) => frame.contentWindow?.postMessage({ id, ...m }, "*");
    try {
      const entity = String(args[0]);
      if (call === "records") reply({ value: await tools["records"]!({ entity }) });
      else if (call === "save") {
        const { id: row = "", ...values } = (args[1] ?? {}) as Record<string, unknown>;
        const res = (await tools["save"]!({ entity, id: row ?? "", values })) as { id: string };
        reply({ value: res.id });
        on.write?.();
      } else if (call === "remove") {
        await tools["remove"]!({ entity, id: args[1] });
        reply({});
        on.write?.();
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
      const soon = useRef<ReturnType<typeof setTimeout>>(undefined);
      reload.current = () => void trigger(props.title, undefined, props.reload);
      useEffect(
        () =>
          serve(frame.current!, tools, {
            height: (h) => setHeight(Math.min(4000, Math.max(80, h))),
            // A widget may save many records in a row.
            write: () => {
              clearTimeout(soon.current);
              soon.current = setTimeout(() => reload.current(), 30);
            },
            error: (message) => console.error(`Widget "${props.title}": ${message}`),
          }),
        [props.title],
      );
      useEffect(() => {
        frame.current?.contentWindow?.postMessage({ changed: true }, "*");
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

/** Loads a widget out of sight, on a copy of the sample data, and presses its buttons. */
export function checkWidget(html: string, app: App): Promise<string | undefined> {
  const press = `;addEventListener("load", () => setTimeout(async () => {
    if (!document.body.innerText.trim() && !document.querySelector("canvas,svg,input,button")) return parent.postMessage({ error: "it shows nothing" }, "*");
    for (let i = 0; i < 25; i++) {
      const all = [...document.querySelectorAll("button:not(:disabled)")];
      if (!all.length) break;
      all[(i * 7) % all.length].click();
      await new Promise((r) => setTimeout(r, 20));
    }
    parent.postMessage({ call: "done" }, "*");
  }, 300))`;
  return new Promise((done) => {
    const frame = document.createElement("iframe");
    frame.sandbox.add("allow-scripts");
    frame.style.cssText = "position:fixed;left:-9999px;width:900px;height:700px";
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
      write: () => frame.contentWindow?.postMessage({ changed: true }, "*"),
    });
    const ended = (e: MessageEvent) => {
      if (e.source === frame.contentWindow && (e.data?.call === "done" || problem)) finish();
    };
    addEventListener("message", ended);
    const timer = setTimeout(() => finish(problem ?? "it hangs"), 6000);
    frame.srcdoc = page(html, press);
    document.body.append(frame);
  });
}
