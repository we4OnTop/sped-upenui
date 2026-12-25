import { expect, it } from "vitest";
import { guardLoops, page } from "../frame";

it("puts a check into every loop that may not end", () => {
  expect(guardLoops("while (a(b)) c(); do x(); while (y)")).toBe(
    "while (__tick(),a(b)) c(); do x(); while (__tick(),y)",
  );
  expect(guardLoops("for (let i = f(1, 2); i < 3; i++) for (;;) {}")).toBe(
    "for (let i = f(1, 2);__tick(), i < 3; i++) for (;__tick();) {}",
  );
  expect(guardLoops("for (const x of [1, 2]) { while (1) {} }")).toBe(
    "for (const x of [1, 2]) { while (__tick(),1) {} }",
  );
});

it("wraps the widget in a page whose policy keeps it from leaving", () => {
  const html = page('<p title="a&amp;b">x</p><script>go()</script>');
  const [outer, inner] = html.split('srcdoc="') as [string, string];
  expect(outer).toContain("default-src 'none'");
  expect(outer).toContain('<iframe sandbox="allow-scripts"');
  expect(inner.split('"')[0]).toContain("<p title=&quot;a&amp;amp;b&quot;>");
});
