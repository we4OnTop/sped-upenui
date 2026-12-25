import { expect, it } from "vitest";
import { guardLoops } from "../frame";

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
