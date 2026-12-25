import { expect, it } from "vitest";
import { fromJson, JSON_PROMPT, parse, PROMPT } from "../index";

it("reads Brief lines out of JSON, also from an unfinished answer", () => {
  const examples = [...JSON_PROMPT.matchAll(/^\{"app":.*$/gm)].map((m) => m[0]);
  expect(examples).toHaveLength(2);
  for (const e of examples) {
    expect(() => JSON.parse(e)).not.toThrow();
    expect(PROMPT).toContain(fromJson(e).trimEnd());
  }
  const half = '{"app":"A \\"b\\"","data":[{"name":"Book","lines":["title*","pages: number","au';
  expect(fromJson(half)).toBe('app A "b"\ndata Book\n  title*\n  pages: number\n');
  expect(parse(fromJson(half)).entities[0]!.fields.map((f) => f.name)).toEqual(["title", "pages"]);
});
