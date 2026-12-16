// One notation for table columns, form fields, record details and chart series:
//   key                 "customer"        → label "Customer", type guessed from the value
//   key:type            "total:EUR"       → formatted as money
//   key:a|b|c           "status:open|paid" → a choice of these values
//   key*                "email*:email"    → required in a form
//   …=Label             "qty:number=Quantity"

import type { Language } from "./language";

export interface FieldSpec {
  key: string;
  label: string;
  /** The spec names its label itself. */
  labelled?: true;
  /** "" when the spec names none: guessed from the value. */
  type: string;
  options?: string[];
  required: boolean;
}

export type Row = Record<string, unknown>;

export const isRecord = (v: unknown): v is Row => !!v && typeof v === "object" && !Array.isArray(v);

/** Rows of a query that has not answered, or that answered with something else, are none. */
export const toRows = (v: unknown): Row[] => (Array.isArray(v) ? v.filter(isRecord) : []);

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "createdAt" → "Created at", "order_id" → "Order ID", "customer.name" → "Customer name". */
export function humanize(key: string): string {
  // Already words, with the capitals they need
  if (/\s/.test(key.trim())) return capitalize(key.trim());
  const words = key
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .split(/[\s._-]+/)
    .filter(Boolean)
    .map((word) => (word.toLowerCase() === "id" ? "ID" : word.toLowerCase()));
  return capitalize(words.join(" "));
}

export function parseField(spec: unknown): FieldSpec {
  const text = String(spec ?? "").trim();
  const eq = text.indexOf("=");
  const head = eq < 0 ? text : text.slice(0, eq);
  const label = eq < 0 ? "" : text.slice(eq + 1).trim();
  const colon = head.indexOf(":");
  const rawKey = (colon < 0 ? head : head.slice(0, colon)).trim();
  const rawType = colon < 0 ? "" : head.slice(colon + 1).trim();
  const required = rawKey.endsWith("*") || rawType.endsWith("*");
  const key = rawKey.replace(/\*$/, "").trim();
  const type = rawType.replace(/\*$/, "").trim();
  const options = type.includes("|")
    ? type
        .split("|")
        .map((option) => option.trim())
        .filter(Boolean)
    : undefined;
  return {
    key,
    label: label || humanize(key),
    ...(label ? { labelled: true as const } : {}),
    type: options ? "select" : type,
    ...(options ? { options } : {}),
    required,
  };
}

/** Specs as the model writes them: one, or a list. Anything else is dropped. */
export const parseFields = (specs: unknown): FieldSpec[] =>
  (Array.isArray(specs) ? specs : [specs])
    .filter((s) => typeof s === "string" && s.trim() !== "")
    .map(parseField);

/** The fields of a record whose keys nobody listed. Nested data has no one-line form. */
export const fieldsOf = (record: Row | undefined): FieldSpec[] =>
  Object.entries(record ?? {})
    .filter(([, value]) => value === null || typeof value !== "object")
    .map(([key]) => parseField(key));

/** "customer.name" reads a nested field. A key that itself has a dot wins. */
export function getPath(row: unknown, path: string): unknown {
  if (!isRecord(row)) return undefined;
  if (path in row) return row[path];
  return path.split(".").reduce<unknown>((v, key) => (isRecord(v) ? v[key] : undefined), row);
}

// ─── Values ─────────────────────────────────────────────────────────────────

const CURRENCY = /^[A-Z]{3}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

export const isCurrency = (type: string) => CURRENCY.test(type);

export const isNumeric = (type: string) =>
  type === "number" || type === "percent" || isCurrency(type);

/** The type to show a value as: the spec's, or the one its value suggests. */
export function typeOf(type: string, value: unknown): string {
  if (type && type !== "select") return type;
  if (type === "select") return "tag";
  if (typeof value === "boolean") return "bool";
  if (typeof value === "number") return "plain";
  if (typeof value === "string" && ISO_DATE.test(value)) return "date";
  if (typeof value === "string" && ISO_DATETIME.test(value)) return "datetime";
  return "text";
}

/** A date without a time is that day everywhere, so it is not read as midnight UTC. */
const toDate = (value: unknown) =>
  typeof value === "string" && ISO_DATE.test(value)
    ? new Date(`${value}T00:00:00`)
    : new Date(value as string | number);

/** A value as one line of text. A value that does not fit its type is shown as it is. */
export function formatValue(
  value: unknown,
  type = "",
  language?: Pick<Language, "locale" | "words">,
): string {
  const locale = language?.locale;
  if (value === null || value === undefined || value === "") return "–";
  const kind = typeOf(type, value);
  if (isNumeric(kind)) {
    const n = Number(value);
    if (!Number.isFinite(n)) return String(value);
    if (kind === "percent") return `${n.toLocaleString(locale, { maximumFractionDigits: 2 })}%`;
    if (kind === "number") return n.toLocaleString(locale);
    try {
      return n.toLocaleString(locale, { style: "currency", currency: kind });
    } catch {
      return n.toLocaleString(locale);
    }
  }
  if (kind === "date" || kind === "datetime") {
    const date = toDate(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return kind === "date"
      ? date.toLocaleDateString(locale, { dateStyle: "medium" })
      : date.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
  }
  if (kind === "bool") {
    const yes = value === true || value === "true";
    return yes ? (language?.words.yes ?? "Yes") : (language?.words.no ?? "No");
  }
  if (Array.isArray(value)) return value.map((v) => formatValue(v, "", language)).join(", ");
  if (isRecord(value)) {
    const name = value["name"] ?? value["title"] ?? value["label"] ?? value["id"];
    return name === undefined ? JSON.stringify(value) : String(name);
  }
  return String(value);
}

// ─── Colors ─────────────────────────────────────────────────────────────────

export const COLORS = ["primary", "secondary", "success", "warning", "error", "info"] as const;
export type Color = (typeof COLORS)[number];

/** The color if it is one: while a program streams in, a prop can hold half a word. */
export const toColor = (v: unknown): Color | undefined => COLORS.find((color) => color === v);

const STATUS_WORDS: [Color, string][] = [
  [
    "success",
    "active approved available completed complete delivered done enabled healthy online open_won paid passed published resolved shipped success successful won yes live in_stock " +
      "aktiv abgeschlossen bestätigt bezahlt erledigt fertig geliefert genehmigt verfügbar versendet",
  ],
  [
    "warning",
    "away due expiring hold in_review medium on_hold paused pending processing review unpaid waiting warning partial low_stock " +
      "ausstehend fällig in_prüfung mittel pausiert wartend",
  ],
  [
    "error",
    "blocked cancelled canceled critical declined error expired failed high late lost offline out_of_stock overdue rejected suspended urgent down " +
      "abgelehnt dringend fehlgeschlagen gesperrt hoch kritisch notfall storniert überfällig",
  ],
  [
    "info",
    "doing draft in_progress invited low new open planned running scheduled started todo trial " +
      "entwurf geplant in_arbeit neu niedrig offen",
  ],
];
const STATUS = new Map(
  STATUS_WORDS.flatMap(([color, words]) => words.split(" ").map((word) => [word, color] as const)),
);

/** The color a status usually has, so a program need not map it. */
export const statusColor = (value: unknown): Color | undefined =>
  STATUS.get(
    String(value ?? "")
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, "_"),
  );

// ─── Options ────────────────────────────────────────────────────────────────

export interface Option {
  value: unknown;
  label: string;
}

/**
 * Choices: plain values, {value, label}, or rows with an id and a name. A row can have a field
 * called "value" that is something else, e.g. what the stock is worth: there the id counts.
 */
export const toOptions = (options: unknown): Option[] =>
  (Array.isArray(options) ? options : [])
    .filter((o) => o !== null && o !== undefined && o !== "")
    .map((o) => {
      if (!isRecord(o)) return { value: o, label: String(o) };
      const given = "label" in o ? (o["value"] ?? o["id"]) : (o["id"] ?? o["value"]);
      const value = given ?? o["name"] ?? o["label"];
      const label = o["label"] ?? o["name"] ?? o["title"] ?? value;
      return { value, label: String(label ?? "") };
    });

/** A label that ends in `*` marks a required field. */
export function parseLabel(label: unknown): { text: string; required: boolean; name: string } {
  const raw = String(label ?? "").trim();
  const text = raw.replace(/\s*\*$/, "");
  const words = text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const name = words
    .map((w, i) => (i === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join("");
  return { text, required: raw.endsWith("*"), name: name || "field" };
}
