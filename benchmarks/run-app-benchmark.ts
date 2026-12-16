// Tokens of one five-screen application, written three ways. Each must render the same tree on
// every screen: the script fails otherwise. Build the packages first (pnpm build:packages).
import { readFileSync } from "fs";
import { join } from "path";
import { encoding_for_model } from "tiktoken";
import { isDeepStrictEqual } from "util";
import { createParser, createStore, evaluateRoot } from "../packages/lang-core/dist/index.mjs";
import { library, promptOptions } from "../packages/libraries/mui/dist/index.mjs";
import { openuiLibrary } from "../packages/react-ui/dist/genui-lib/index.mjs";

const VARIANTS = {
  today: "Named references (the default prompt's style)",
  inlined: "Inlined, no new syntax",
  app: "Screens and templates (appMode)",
} as const;
type Variant = keyof typeof VARIANTS;

/** The screens, by their name in each program. */
const SCREENS: Record<Variant, string>[] = [
  { today: "home", inlined: "home", app: "home" },
  { today: "orders", inlined: "orders", app: "list" },
  { today: "order", inlined: "order", app: "detail" },
  { today: "customers", inlined: "customers", app: "people" },
  { today: "newOrder", inlined: "newOrder", app: "add" },
];

const DATA: Record<string, unknown> = {
  orders: {
    rows: [
      { id: "A1", customer: "Ada", total: 120, status: "open" },
      { id: "A2", customer: "Lin", total: 80, status: "shipped" },
    ],
  },
  revenue: {
    rows: [
      { month: "Jan", total: 900 },
      { month: "Feb", total: 1200 },
    ],
  },
  order: {
    id: "A1",
    customer: "Ada",
    total: 120,
    status: "open",
    date: "2026-01-05",
    items: [{ name: "Desk lamp", qty: 2, price: 60 }],
  },
  customers: { rows: [{ name: "Ada", email: "ada@example.com", orders: 1, total: 120 }] },
};

const read = (variant: Variant) =>
  readFileSync(join("samples", "app", `order-desk.${variant}.oui`), "utf-8").trim();

const parser = createParser(openuiLibrary.toJSONSchema(), openuiLibrary.root);

/** The tree a screen renders. Actions differ by design (@Go against @Set), so they are left out. */
function tree(text: string, screen: string): unknown {
  const result = parser.parse(text);
  if (result.meta.errors.length) throw new Error(JSON.stringify(result.meta.errors, null, 2));
  const store = createStore();
  store.initialize(result.stateDeclarations, { $screen: screen });
  const ctx = {
    getState: (name: string) => store.get(name) ?? null,
    resolveRef: (name: string) => DATA[name] ?? null,
  };
  const show = (value: any): unknown => {
    if (Array.isArray(value)) return value.map(show);
    if (!value || typeof value !== "object") return value;
    if (Array.isArray(value.steps)) return "action";
    const entries = Object.entries(value.type === "element" ? value.props : value);
    const props = Object.fromEntries(entries.map(([k, v]) => [k, show(v)]));
    return value.type === "element" ? { type: value.typeName, props } : props;
  };
  return show(evaluateRoot(result, { ctx, library: openuiLibrary as never, store }));
}

const enc = encoding_for_model("gpt-5");
const tokens = (text: string) => enc.encode(text).length;

for (const names of SCREENS) {
  const expected = tree(read("today"), names.today);
  for (const variant of ["inlined", "app"] as const) {
    if (!isDeepStrictEqual(tree(read(variant), names[variant]), expected)) {
      throw new Error(`${variant} renders screen "${names[variant]}" differently`);
    }
  }
}

const base = tokens(read("today"));
console.log("\n| Program | Tokens | vs today |\n|---|---:|---:|");
for (const variant of Object.keys(VARIANTS) as Variant[]) {
  const count = tokens(read(variant));
  const change = (((count - base) / base) * 100).toFixed(1);
  console.log(`| ${VARIANTS[variant]} | ${count} | ${variant === "today" ? "" : `${change}%`} |`);
}

// Other components, so another tree: only its size is comparable
const mui = readFileSync(join("samples", "app", "order-desk.mui.oui"), "utf-8").trim();
const { meta } = createParser(library.toJSONSchema(), library.root).parse(mui);
if (meta.errors.length) throw new Error(JSON.stringify(meta.errors, null, 2));
console.log(`\nWith the Material UI library: ${tokens(mui)} tokens.`);

const prompt = (options: object) => tokens(openuiLibrary.prompt({ toolCalls: true, ...options }));
const [plain, app] = [prompt({}), prompt({ appMode: true })];
console.log(`\nSystem prompt: ${plain} tokens, with appMode ${app} (+${app - plain}).`);
console.log(`Material UI library: ${tokens(library.prompt(promptOptions))} tokens.\n`);
enc.free();
