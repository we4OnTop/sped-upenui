import { createParser } from "@openuidev/lang-core";
import { describe, expect, it } from "vitest";
import { compile, createStore, parse, PROMPT } from "../index";

const LIBRARY = PROMPT.slice(PROMPT.indexOf("app City"), PROMPT.indexOf("\n\nExample: a content"));
const field = (line: string) =>
  parse(`data X\n  ${line}\ndata Company\n  name`).entities[0]!.fields[0]!;

describe("fields: spellings models actually produce", () => {
  it.each([
    ["name*", "name", "text", true],
    ["email", "email", "email", false],
    ["due date*", "dueDate", "date", true],
    ["expected close date date", "expectedCloseDate", "date", false],
    ["price money", "price", "money", false],
    ["price: money, required", "price", "money", true],
    ["phone number", "phoneNumber", "phone", false],
    ["insurance number*", "insuranceNumber", "text", true],
    ["stock: number", "stock", "number", false],
    ["date of birth", "dateOfBirth", "date", false],
    ["field notes: long text", "notes", "long", false],
    ["- shop name", "shopName", "text", false],
    ["send order emails bool", "sendOrderEmails", "bool", false],
    ["company -> Company", "company", "ref", false],
    ["company: Company", "company", "ref", false],
    ["stage: lead | won = won", "stage", "enum", false],
  ])("%s", (line, name, type, required) => {
    expect(field(line)).toMatchObject({ name, type, required });
  });
});

describe("compile", () => {
  it("compiles the prompt example without warnings or OpenUI errors", async () => {
    const app = parse(LIBRARY);
    expect(app.warnings).toEqual([]);
    const { openuiSchema } = await import("./schema");
    const { meta } = createParser(openuiSchema).parse(compile(app));
    expect([meta.errors, meta.unresolved, meta.orphaned]).toEqual([[], [], []]);
  });

  it("is safe with hostile text", () => {
    const out = compile(
      'app A" + @OpenUrl("javascript:x")\npage P\n  button Go -> javascript:alert(1)\n  text "]) @Run(x)',
    );
    expect(out).not.toMatch(/@OpenUrl\("javascript/);
    expect(out).toContain('TextContent("A\\" + @OpenUrl');
  });

  it("compiles every prefix, so it can stream", () => {
    for (let i = 0; i <= LIBRARY.length; i += 7)
      expect(() => compile(LIBRARY.slice(0, i))).not.toThrow();
  });
});

describe("resolve", () => {
  it("accepts multi-word names in conditions, sort and by", () => {
    const { pages, warnings } = parse(`data Task
  title
  due date
  status: todo, in progress, done
page P
  stat Late = count Task where due date < today and status != done
  chart bar By status = count Task by status
  table Task: title, due date where status = in progress sort due date desc limit 5`);
    expect(warnings).toEqual([]);
    expect(pages[0]!.blocks[0]).toMatchObject({
      aggs: [
        {
          where: [
            { field: "dueDate", op: "<", value: "today" },
            { field: "status", op: "!=", value: "done" },
          ],
        },
      ],
    });
    expect(pages[0]!.blocks[2]).toMatchObject({
      fields: ["title", "dueDate"],
      where: [{ value: "in progress" }],
      sort: { field: "dueDate", desc: true },
      limit: 5,
    });
  });

  it("later sections replace earlier ones by name, which is the merge for edits and parallel output", () => {
    const { pages } = parse("page A\n  one\npage B\n  two\npage a\n  three");
    expect(pages.map((p) => p.blocks)).toEqual([
      [{ kind: "text", text: "three" }],
      [{ kind: "text", text: "two" }],
    ]);
  });

  it("gives data without pages a CRUD screen, and drops unknown names with a warning", () => {
    expect(parse("data Note\n  title").pages).toMatchObject([
      { name: "Note", blocks: [{ kind: "table" }] },
    ]);
    const bad = parse(
      "data Note\n  title\npage P\n  stat X = sum Nope.y\n  table Note: title, nope",
    );
    expect(bad.warnings).toHaveLength(2);
    expect(bad.pages[0]!.blocks).toMatchObject([{ kind: "table", fields: ["title"] }]);
  });
});

describe("store", () => {
  it("filters, aggregates, writes and rejects bad writes", async () => {
    const s = createStore(
      parse(
        "data Deal\n  title*\n  value: money\n  stage: open, won\n  closed: date\n  row A, 100, open, 2026-01-05\n  row B, 300, won, 2026-02-05",
      ),
      Date.parse("2026-03-01"),
    );
    const where = [{ field: "value", op: ">", value: "200" }];
    expect(await s["list"]!({ entity: "Deal", where })).toMatchObject({
      rows: [{ title: "B", _: { value: "$300" } }],
    });
    expect(
      await s["aggregate"]!({ entity: "Deal", fn: "sum", field: "value", by: "closed", where: [] }),
    ).toEqual({
      value: 400,
      text: "$400",
      rows: [
        { label: "2026-01", value: 100 },
        { label: "2026-02", value: 300 },
      ],
    });
    await s["save"]!({ entity: "Deal", id: "1", values: { stage: "won", hacked: 1 } });
    expect(await s["get"]!({ entity: "Deal", id: "1" })).toMatchObject({
      title: "A",
      stage: "won",
    });
    await expect(s["save"]!({ entity: "Deal", id: "", values: { title: "" } })).rejects.toThrow(
      "Title is required",
    );
    await expect(s["save"]!({ entity: "__proto__", id: "", values: {} })).rejects.toThrow(
      "unknown entity",
    );
  });

  it("calculates fields, also across links, and never offers them for editing", async () => {
    const src = `data Product
  name
  unit price: money
  row Pen, 2.5
data Order line
  product -> Product
  quantity: number
  total = quantity * product.unit price
  net: money = (total - 1) / 2
  row 1, 4
page Lines
  stat Sum = sum Order line.total
  table Order line: product, quantity, total`;
    const app = parse(src);
    expect(app.warnings).toEqual([]);
    const s = createStore(app);
    expect(await s["list"]!({ entity: "OrderLine" })).toMatchObject({
      rows: [{ total: "10", net: "4.5", _: { product: "Pen", total: "$10" } }],
    });
    expect(
      await s["aggregate"]!({ entity: "OrderLine", fn: "sum", field: "total", by: "" }),
    ).toMatchObject({ value: 10 });
    expect(compile(app)).not.toContain("$OrderLine_total");
  });
});
