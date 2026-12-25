/** The document a widget runs in: policy, base styles and the `app` object of WIDGET_PROMPT. */

// No network at all, not even for images: a widget must not be able to send records anywhere.
const CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; form-action 'none'; base-uri 'none'";
const STYLE = `:root{--accent:#2563eb;--soft:#f4f4f5;--line:#d9d9de;--muted:#6b7280;--good:#15803d;--bad:#b91c1c}
*{box-sizing:border-box}body{margin:0;padding:2px;font:15px/1.5 Inter,system-ui,sans-serif;color:#18181b;overflow-x:auto}
h2,h3{margin:.4em 0;font-size:1.1em}button,input,select{font:inherit;padding:6px 12px;border:1px solid var(--line);border-radius:8px;background:#fff;color:inherit}
input[type=range],input[type=checkbox],input[type=radio]{padding:0}button{cursor:pointer}button:disabled{opacity:.5;cursor:default}
button.primary{background:var(--accent);border-color:var(--accent);color:#fff}button.danger{color:var(--bad)}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}label{display:inline-flex;gap:6px;align-items:center}
table{border-collapse:collapse;width:100%}td,th{padding:6px 8px;border-bottom:1px solid var(--line);text-align:left}
.row{display:flex;flex-wrap:wrap;gap:12px;align-items:center}.card{border:1px solid var(--line);border-radius:12px;padding:14px;background:#fff}
.muted{color:var(--muted)}.big{font-size:2em;font-weight:600}.badge{background:var(--soft);border-radius:99px;padding:2px 10px;font-size:.85em}`;

/** The `app` object of WIDGET_PROMPT, inside the frame. */
const BRIDGE = `(() => {
  const waiting = new Map(), watchers = [];
  let n = 0;
  const host = parent.parent;
  const post = (m) => host.postMessage(m, "*");
  const call = (name, ...args) => new Promise((ok, no) => { waiting.set(++n, [ok, no]); post({ id: n, call: name, args }); });
  const fail = (e) => post({ error: (window.__check ? window.__check + ": " : "") + String((e && e.message) || e) });
  const draw = async (f) => { try { await f(); } catch (e) { fail(e); } };
  addEventListener("error", (e) => fail(e.error || e.message));
  addEventListener("unhandledrejection", (e) => { e.preventDefault(); fail(e.reason); });
  addEventListener("message", (e) => {
    if (e.source !== host) return;
    const { id, value, error, changed } = e.data;
    if (changed) watchers.forEach(draw);
    const w = waiting.get(id);
    if (w) { waiting.delete(id); error ? w[1](new Error(error)) : w[0](value); }
  });
  // Resolves when no call has been under way for a moment.
  window.__idle = async () => { for (let calm = 0; calm < 3; calm = waiting.size ? 0 : calm + 1) await new Promise((r) => setTimeout(r, 30)); };
  let since = 0;
  // Called by every loop: one that keeps the page busy is stopped, because it would freeze the app too.
  window.__tick = () => {
    if (!since) { since = performance.now(); setTimeout(() => (since = 0)); }
    if (performance.now() - since > 2000) throw new Error("a loop does not end");
    return true;
  };
  window.app = {
    list: (name) => call("records", name),
    save: (name, values) => call("save", name, values),
    remove: (name, id) => call("remove", name, id),
    watch: (f) => { watchers.push(f); return draw(f); },
  };
  const size = () => post({ height: Math.ceil(document.documentElement.getBoundingClientRect().height) });
  addEventListener("load", () => { new ResizeObserver(size).observe(document.documentElement); size(); });
})()`;

/** The helpers of TEST_PROMPT, and a run of check number `n`. Synthetic pointers cannot be captured, so that is imitated. */
export const trial = (tests: string, n: number) => `
const __tests = [];
const test = (name, run) => __tests.push([name, run]);
const expect = (ok, wrong) => { if (!ok) throw new Error(wrong || "not as expected"); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const find = (text) => {
  const shown = (e) => (e.innerText ?? e.textContent).trim() || e.placeholder || "";
  const all = [...document.body.querySelectorAll("*")].filter((e) => !/^(SCRIPT|STYLE)$/.test(e.tagName) && (e.getClientRects().length || e.tagName === "OPTION") && shown(e).includes(text));
  // Small models also pass selectors.
  const picked = /^[#.][\\w-]+$/.test(text) && document.querySelector(text);
  // "Open" means the button, not a label or a longer text with that word.
  const hit = picked || all.find((e) => e.tagName === "BUTTON" && shown(e) === text) || all.find((e) => !all.some((x) => x !== e && e.contains(x)));
  if (!hit) throw new Error('nothing shows "' + text + '"');
  return hit;
};
let __held = null;
Element.prototype.setPointerCapture = function () { __held = this; };
Element.prototype.releasePointerCapture = () => { __held = null; };
Element.prototype.hasPointerCapture = function () { return __held === this; };
const __point = (type, target, x, y) => (__held || target).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 1, isPrimary: true, pointerType: "mouse", button: 0, buttons: type === "pointerup" ? 0 : 1, clientX: x, clientY: y }));
const __middle = (e) => { if (!e) throw new Error("the element is not there"); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; };
// What lies under something else cannot be reached by a person either.
const __reach = (e, x, y) => {
  const top = document.elementFromPoint(x, y);
  if (top && !e.contains(top) && !top.contains(e)) throw new Error('"' + (e.innerText || e.id || e.tagName).trim().slice(0, 40) + '" is covered by "' + (top.innerText || top.id || top.tagName).trim().slice(0, 40) + '"');
};
const click = async (e) => {
  if (e && e.tagName === "OPTION") return type(e.closest("select"), e.value);
  const [x, y] = __middle(e);
  __reach(e, x, y);
  __point("pointerdown", e, x, y); __point("pointerup", e, x, y); __held = null;
  e.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y }));
  await __idle();
};
const type = async (e, value) => {
  __middle(e);
  if (e.type === "checkbox" || e.type === "radio") { if (e.checked !== (String(value) === "true")) e.click(); }
  else { e.value = value; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); }
  await __idle();
};
const drag = async (from, to) => {
  const [a, b] = __middle(from), [c, d] = __middle(to);
  __reach(from, a, b); __reach(to, c, d);
  __point("pointerdown", from, a, b);
  for (let i = 1; i <= 8; i++) { const x = a + ((c - a) * i) / 8, y = b + ((d - b) * i) / 8; __point("pointermove", document.elementFromPoint(x, y) || to, x, y); await wait(10); }
  __point("pointerup", document.elementFromPoint(c, d) || to, c, d); __held = null;
  await __idle();
};
${guardLoops(tests).replace(/<\/script/gi, "<\\/script")}
;addEventListener("load", () => setTimeout(async () => {
  const [name, run] = __tests[${n}] || ["", () => {}];
  window.__check = name;
  try { await __idle(); await Promise.race([run(), wait(6000).then(() => { throw new Error("it takes too long"); })]); }
  catch (e) { parent.parent.postMessage({ error: name + ": " + ((e && e.message) || e) }, "*"); }
  parent.parent.postMessage({ call: "done" }, "*");
}, 100))`;

/** `while (a)` becomes `while (__tick(), a)`, and `for (a; b; c)` becomes `for (a; __tick(), b; c)`. */
export function guardLoops(js: string): string {
  let res = "";
  let at = 0;
  for (const m of js.matchAll(/\b(for|while)\s*\(/g)) {
    let i = m.index + m[0].length;
    if (m[1] === "for") {
      for (let depth = 0; i < js.length && depth >= 0 && (js[i] !== ";" || depth); i++)
        depth += "([{".includes(js[i]!) ? 1 : ")]}".includes(js[i]!) ? -1 : 0;
      // for (x of y) always ends.
      if (js[i++] !== ";") continue;
    }
    if (i < at) continue;
    res += js.slice(at, i) + (/^\s*;/.test(js.slice(i)) ? "__tick()" : "__tick(),");
    at = i;
  }
  return res + js.slice(at);
}

const policy = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}">`;
/**
 * A frame in a frame: a policy cannot keep a page from moving on to another address, and taking records
 * along in it. The policy of the page around it can.
 */
export const page = (html: string, extra = "") => {
  const inner = `<!doctype html><html><head>${policy}<style>${STYLE}</style><script>${BRIDGE}${extra}</script></head><body>${
    // As a module, so that \`await\` works at the top level.
    html.replace(
      /<script\b[^>]*>([\s\S]*?)<\/script>/gi,
      (_, js: string) => `<script type="module">${guardLoops(js)}</script>`,
    )
  }</body></html>`;
  return `<!doctype html><html><head>${policy}<style>body{margin:0}iframe{display:block;border:0;width:100%;height:100vh}</style></head><body><iframe sandbox="allow-scripts" srcdoc="${inner.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}"></iframe></body></html>`;
};
