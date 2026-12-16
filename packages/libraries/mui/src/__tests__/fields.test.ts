import { describe, expect, it } from "vitest";
import {
  formatValue,
  getPath,
  humanize,
  parseField,
  parseFields,
  parseLabel,
  statusColor,
  toOptions,
} from "../lib/fields";
import { findIcon, ICON_NAMES } from "../lib/icons";

describe("the Field notation", () => {
  it("reads key, type, label, choices and required", () => {
    expect(parseField("createdAt")).toEqual({
      key: "createdAt",
      label: "Created at",
      type: "",
      required: false,
    });
    expect(parseField("total:EUR=Total amount")).toMatchObject({
      key: "total",
      type: "EUR",
      label: "Total amount",
    });
    expect(parseField("status*:open|in progress")).toMatchObject({
      key: "status",
      type: "select",
      options: ["open", "in progress"],
      required: true,
    });
    // The star is also understood after the type, and a label may hold the signs of the notation
    expect(parseField("email:email*=E-mail: work*")).toMatchObject({
      type: "email",
      label: "E-mail: work*",
      required: true,
    });
  });

  it("drops what is no field, as a half-streamed list has it", () => {
    expect(parseFields(["a", null, "", 3, {}])).toHaveLength(1);
    expect(parseFields(undefined)).toEqual([]);
    expect(parseFields("a")).toHaveLength(1);
  });

  it("names keys", () => {
    expect(humanize("order_id")).toBe("Order ID");
    expect(humanize("customer.firstName")).toBe("Customer first name");
    expect(humanize("in Arbeit")).toBe("In Arbeit");
  });

  it("reads nested data, and prefers a key that has the dot itself", () => {
    expect(getPath({ customer: { name: "Ada" } }, "customer.name")).toBe("Ada");
    expect(getPath({ "a.b": 1, a: { b: 2 } }, "a.b")).toBe(1);
    expect(getPath({ a: null }, "a.b")).toBeUndefined();
    expect(getPath(null, "a")).toBeUndefined();
  });
});

describe("values", () => {
  it("formats by type, and shows a value that does not fit as it is", () => {
    expect(formatValue(12.5, "percent")).toMatch(/^12[.,]5%$/);
    expect(formatValue(5, "EUR")).toContain("€");
    expect(formatValue("5", "EUR")).toContain("€");
    expect(formatValue("n/a", "EUR")).toBe("n/a");
    expect(formatValue("soon", "date")).toBe("soon");
    expect(formatValue(0)).toBe("0");
    expect(formatValue(false)).toBe("No");
    expect(formatValue(null, "EUR")).toBe("–");
    expect(formatValue({ id: 1, name: "Ada" })).toBe("Ada");
  });

  it("shows a date without a time as that day in every time zone", () => {
    expect(formatValue("2026-01-05")).toContain("5");
    expect(formatValue("2026-01-05")).toBe(formatValue("2026-01-05T12:00:00", "date"));
  });

  it("colors status words however they are written", () => {
    expect(statusColor("Paid")).toBe("success");
    expect(statusColor("in progress")).toBe("info");
    expect(statusColor("In-Review")).toBe("warning");
    expect(statusColor("Zürich")).toBeUndefined();
  });

  it("takes options as text, pairs or rows", () => {
    expect(toOptions(["a", { value: 1, label: "One" }, { id: 7, name: "Ada" }, null])).toEqual([
      { value: "a", label: "a" },
      { value: 1, label: "One" },
      { value: 7, label: "Ada" },
    ]);
    // The value of a row with an id is data, e.g. what the stock is worth
    expect(toOptions([{ id: "M-5", name: "Switch", value: 46 }])).toEqual([
      { value: "M-5", label: "Switch" },
    ]);
  });

  it("names a form field after its label", () => {
    expect(parseLabel("First name*")).toEqual({
      text: "First name",
      required: true,
      name: "firstName",
    });
    expect(parseLabel("Größe").name).toBe("größe");
    expect(parseLabel("").name).toBe("field");
  });
});

describe("icons", () => {
  it("finds a name in any spelling, and nothing for an unknown one", () => {
    expect(findIcon("shopping_cart")).toBe(findIcon("ShoppingCart"));
    expect(findIcon("EditOutlined")).toBe(findIcon("Edit"));
    expect(findIcon("users")).toBe(findIcon("People"));
    expect(findIcon("constructor")).toBeUndefined();
    expect(findIcon(undefined)).toBeUndefined();
    expect(ICON_NAMES.every((name) => findIcon(name))).toBe(true);
  });
});
