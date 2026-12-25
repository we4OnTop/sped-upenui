/**
 * Brief inside JSON, for providers that enforce a JSON schema: each line is a string. The schema has no
 * recursion and stays far below every known size limit. Writing the whole app as JSON fields instead
 * needs twice the tokens and made a small model lose parts of the app.
 */
import { PROMPT } from "./prompt";

const sections = (head: string) => ({
  type: "array",
  items: {
    type: "object",
    properties: {
      [head]: { type: "string" },
      lines: { type: "array", items: { type: "string" } },
    },
    required: [head, "lines"],
    additionalProperties: false,
  },
});
export const JSON_SCHEMA = {
  type: "object",
  properties: { app: { type: "string" }, data: sections("name"), pages: sections("title") },
  required: ["app", "data", "pages"],
  additionalProperties: false,
};

const toJson = (brief: string) => {
  const res = {
    app: "",
    data: [] as { name: string; lines: string[] }[],
    pages: [] as { title: string; lines: string[] }[],
  };
  let lines: string[] = [];
  for (const line of brief.trimEnd().split("\n")) {
    const [, kind, title = ""] = /^(app|data|page) (.*)$/.exec(line) ?? [];
    if (kind === "app") res.app = title;
    else if (kind === "data") res.data.push({ name: title, lines: (lines = []) });
    else if (kind === "page") res.pages.push({ title, lines: (lines = []) });
    else lines.push(line.slice(2));
  }
  return JSON.stringify(res);
};
/** Use instead of PROMPT, together with JSON_SCHEMA. */
export const JSON_PROMPT = PROMPT.replace(
  /^.*\n/,
  `Write the requested app as one minified JSON object: {"app":Title,"data":[{"name":Name,"lines":[...]}],"pages":[{"title":Title,"lines":[...]}]}. Output only JSON. Every line is one string in the notation below; indent nested lines with two spaces inside the string.\n`,
).replace(
  /(Example: .*\n)([\s\S]*?)(?=\nExample|$)/g,
  (_, title, brief) => `${title}${toJson(brief)}\n`,
);

/** Brief from such an answer, also while it is still arriving. */
export function fromJson(text: string): string {
  const res: string[] = [];
  let name = "";
  for (const m of text.matchAll(/("(?:[^"\\]|\\.)*")(\s*:)?/g)) {
    let value: string;
    try {
      value = JSON.parse(m[1]!);
    } catch {
      continue;
    }
    if (m[2]) name = value;
    else if (name === "lines") res.push(...value.split("\n").map((l) => `  ${l}`));
    else if (value)
      res.push(`${name === "app" ? "app" : name === "name" ? "data" : "page"} ${value}`);
  }
  return res.map((l) => `${l}\n`).join("");
}
