// @vitest-environment jsdom
import { createTheme, getContrastRatio, ThemeProvider } from "@mui/material/styles";
import { createParser, Renderer, type ActionEvent, type OpenUIError } from "@openuidev/react-lang";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { library, promptOptions } from "../index";

type Args = Record<string, unknown>;
type Tools = Record<string, (args: Args) => Promise<unknown>>;

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
let complaints: string[];

beforeEach(() => {
  (globalThis as Record<string, unknown>)["IS_REACT_ACT_ENVIRONMENT"] = true;
  complaints = [];
  for (const level of ["error", "warn"] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      const text = args.map(String).join(" ");
      // jsdom measures nothing, so the grid and the charts see a page without a size
      if (!/empty width|useResizeContainer|Not implemented/.test(text)) complaints.push(text);
    });
  }
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  expect(complaints).toEqual([]);
});

const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 20))));

async function start(response: string, tools: Tools = {}, isStreaming = false) {
  const actions: ActionEvent[] = [];
  let errors: OpenUIError[] = [];
  await act(async () =>
    root.render(
      <Renderer
        response={response}
        library={library}
        isStreaming={isStreaming}
        toolProvider={tools}
        onAction={(e) => void actions.push(e as ActionEvent)}
        onError={(e) => void (errors = e)}
      />,
    ),
  );
  await settle();
  expect(errors).toEqual([]);
  return { actions };
}

const text = (selector = "main") => document.querySelector(selector)?.textContent ?? "";
const errorsShown = () =>
  [...document.querySelectorAll(".MuiFormHelperText-root.Mui-error")].map((e) => e.textContent);

async function click(label: string, scope: ParentNode = document) {
  const found = [...scope.querySelectorAll<HTMLElement>("button,[role=button],[role=menuitem]")]
    .filter((b) => b.textContent?.trim() === label || b.getAttribute("aria-label") === label)
    .at(0);
  if (!found) throw new Error(`No button "${label}"`);
  await act(async () => found.click());
  await settle();
}

async function type(name: string, value: string) {
  const input = document.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const USERS = `root = AppShell("App", [NavItem("Users", @Go(list)), NavItem("About", @Go(about))], @Outlet(list))
list = Page("Users", [DataTable(users.rows, ["name", "role:tag", "spent:EUR"], $id, @Go(one), "All", [Button("New", @Go(add))], [IconButton("Edit", @Go(edit), "Edit"), ConfirmButton("Delete", Action([@Run(remove), @Run(users)]))])])
one = Page("User", [Details(user, ["name", "email"])])
add = Page("New user", [Editor(create)])
edit = Page("Edit user", [Editor(save, user)])
about = Page("About", ["Text"])
Editor(run, record) = RecordForm($draft, ["name*", "email*:email", "spent:EUR", "admin:bool"], [Button("Save", Action([@Run(run), @Run(users), @Reset($draft), @Back()]))], record)
users = Query("users", {}, {rows: []})
user = Query("user", {id: $id}, {})
create = Mutation("create", $draft)
save = Mutation("save", $draft)
remove = Mutation("remove", {id: $id})`;

function usersBackend() {
  let rows: Args[] = [
    { id: 1, name: "Ada", email: "ada@example.com", role: "active", spent: 5 },
    { id: 2, name: "Lin", email: "lin@example.com", role: "blocked", spent: 7, value: "kept" },
  ];
  const calls: [string, Args][] = [];
  const tool = (name: string, run: (args: Args) => unknown) => async (args: Args) => {
    calls.push([name, args]);
    return run(args);
  };
  const tools: Tools = {
    users: tool("users", () => ({ rows })),
    user: tool("user", ({ id }) => rows.find((r) => r["id"] === id) ?? {}),
    create: tool("create", (args) => void (rows = [...rows, { id: 3, ...args }])),
    save: tool("save", (a) => void (rows = rows.map((r) => (r["id"] === a["id"] ? a : r)))),
    remove: tool("remove", ({ id }) => void (rows = rows.filter((r) => r["id"] !== id))),
  };
  return { tools, calls, writes: () => calls.filter(([n]) => !n.startsWith("user")) };
}

describe("an application of records", () => {
  it("opens the record of a clicked row, keeps its menu entry, and goes back", async () => {
    const { tools } = usersBackend();
    await start(USERS, tools);
    expect(text()).toContain("Ada");
    expect(text()).toContain("€");
    expect(document.querySelector("[aria-label=Back]")).toBeNull();

    await act(async () =>
      document.querySelectorAll<HTMLElement>(".MuiDataGrid-row")[1]!.querySelector("div")!.click(),
    );
    await settle();
    expect(text()).toContain("lin@example.com");
    expect(text("[aria-current=page]")).toBe("Users");
    await click("Back");
    expect(text()).toContain("Ada");

    await click("About");
    expect(text("[aria-current=page]")).toBe("About");
    // The menu led here, so there is no arrow, although there is a history
    expect(document.querySelector("[aria-label=Back]")).toBeNull();
  });

  it("creates: checks the fields, sends the draft as arguments and empties it", async () => {
    const { tools, writes } = usersBackend();
    await start(USERS, tools);
    await click("New");
    await type("email", "bo");
    await click("Save");
    expect(errorsShown()).toHaveLength(2);
    expect(writes()).toEqual([]);

    await type("name", "Bo");
    expect(errorsShown()).toHaveLength(1);
    await type("email", "bo@example.com");
    await type("spent", "12.5");
    await click("Save");
    expect(writes()).toEqual([["create", { name: "Bo", email: "bo@example.com", spent: 12.5 }]]);
    expect(text()).toContain("Bo");
    await click("New");
    expect(document.querySelector<HTMLInputElement>("[name=name]")!.value).toBe("");
  });

  it("edits the row of the button: the loaded record fills the form and keeps its other fields", async () => {
    const { tools, writes } = usersBackend();
    await start(USERS, tools);
    await click("Edit", document.querySelectorAll(".MuiDataGrid-row")[1]!);
    expect(text("h2")).toBe("Edit user");
    expect(document.querySelector<HTMLInputElement>("[name=name]")!.value).toBe("Lin");
    await type("name", "Lin Wu");
    await click("Save");
    expect(writes()).toEqual([
      [
        "save",
        {
          id: 2,
          name: "Lin Wu",
          email: "lin@example.com",
          role: "blocked",
          spent: 7,
          value: "kept",
        },
      ],
    ]);
    expect(text()).toContain("Lin Wu");
  });

  it("deletes only after the question, and does not open the row", async () => {
    const { tools, writes } = usersBackend();
    await start(USERS, tools);
    await click("Delete", document.querySelectorAll(".MuiDataGrid-row")[0]!);
    expect(writes()).toEqual([]);
    await click("Delete", document.querySelector("[role=dialog]")!);
    expect(writes()).toEqual([["remove", { id: 1 }]]);
    expect(text()).not.toContain("Ada");
    expect(text("h2")).toBe("Users");
  });
});

describe("forms", () => {
  const form = (fields: string) =>
    `root = Page("Form", [Form([${fields}], [Button("Send", @ToAssistant("send"))], "Contact")])`;

  it("sends unbound fields by their labels, with the values they start with", async () => {
    const { actions } = await start(form(`TextField("First name*"), TextField("City", "Bern")`));
    await click("Send");
    expect(errorsShown()).toEqual(["This field is required"]);
    expect(actions).toEqual([]);
    await type("firstName", "Ada");
    await click("Send");
    expect(actions[0]!.formName).toBe("contact");
    expect(actions[0]!.formState).toMatchObject({
      contact: { firstName: { value: "Ada" }, city: { value: "Bern" } },
    });
  });

  it("keeps the type of an option's value", async () => {
    const { actions } = await start(
      form(`RadioGroup("Size", [{id: 1, name: "S"}, {id: 2, name: "M"}], $size)`),
    );
    await act(async () => document.querySelectorAll<HTMLInputElement>("[type=radio]")[1]!.click());
    await click("Send");
    expect(actions[0]!.formState!["$size"]).toBe(2);
  });

  it("checks the open step of a wizard before the next one", async () => {
    await start(
      form(`Stepper([Step("Who", [TextField("Name*")]), Step("Where", [TextField("City*")])])`),
    );
    await click("Next");
    expect(errorsShown()).toHaveLength(1);
    await type("name", "Ada");
    await click("Next");
    expect(document.querySelector("[name=city]")).not.toBeNull();
    await click("Back");
    expect(document.querySelector<HTMLInputElement>("[name=name]")!.value).toBe("Ada");
  });

  it("shows read-only ratings of a list each with its own value", async () => {
    await start(`root = Page("R", [@Each([{n: 2}, {n: 5}], "r", Rating("", r.n, true))])`);
    const labels = [...document.querySelectorAll(".MuiRating-root")].map((r) =>
      r.getAttribute("aria-label"),
    );
    expect(labels).toEqual(["2 Stars", "5 Stars"]);
  });
});

describe("robustness", () => {
  const ODD = `root = AppShell("A", [NavItem("A", @Go(a), "Nope")], @Outlet(a), null, "no color")
a = Page("A", [DataTable(data.rows, ["a"]), DataTable(data.none, data.none), Details(data.none), Board(data.rows, "a", ["x"], ["a"]), BarChart(data.rows, "a", "b", "T"), PieChart(data.none, "a", "b", "T"), Kpi("K", data.none), Chip(data.none), Avatar(data.none), Text(data.none, data.none, "nope"), Select("S", data.none), Markdown(data.none), Link("x", @OpenUrl("https://example.com"))])
data = Query("data", {}, {rows: "not rows"})`;

  it("renders data of the wrong shape, unknown icons and colors without an exception", async () => {
    await act(async () =>
      root.render(
        <Renderer
          response={ODD}
          library={library}
          toolProvider={{ data: async () => ({ rows: [{ a: null }, { a: { b: [1] } }, 3] }) }}
        />,
      ),
    );
    await settle();
    expect(text("h2")).toBe("A");
    expect(document.querySelectorAll(".MuiDataGrid-row").length).toBeGreaterThan(0);
  });

  it("links only to web, mail and phone addresses from data", async () => {
    const link = (url: string) => `{url: "${url}"}`;
    await start(
      `root = Page("L", [@Each([${link("javascript:alert(1)")}, ${link("https://a.example")}, ${link("b@example.com")}], "r", Details(r, ["url:link"]))])`,
    );
    const links = [...document.querySelectorAll("dd a")].map((a) => a.getAttribute("href"));
    expect(links).toEqual(["https://a.example", "mailto:b@example.com"]);
    expect(text("dd")).toBe("javascript:alert(1)");
  });

  it("shows the listed columns of a board, or those of the data if none of them fits", async () => {
    const board = (columns: string) => `root = AppShell("App", [], @Outlet(b))
b = Page("B", [Board(data.rows, "state", ${columns}, ["name"])])
data = Query("data", {}, {rows: []})`;
    const tools = {
      data: async () => ({
        rows: [
          { id: 1, name: "One", state: "new" },
          { id: 2, name: "Two", state: "done" },
          { id: 3, name: "Three", state: "void" },
        ],
      }),
    };
    await start(board('["new", "done"]'), tools);
    expect(text()).toContain("Two");
    expect(text()).not.toContain("Three");
    await start(board('["x", "y"]'), tools);
    expect(text()).toContain("Three");
  });

  it("keeps a dark brand color readable on a dark background", async () => {
    const program = `root = AppShell("App", [], Page("P", [Link("Go", @OpenUrl("https://a.example"))]), null, "#1f5f8b")`;
    const colorOn = async (mode: "light" | "dark") => {
      await act(async () =>
        root.render(
          <ThemeProvider theme={createTheme({ palette: { mode } })}>
            <Renderer response={program} library={library} />
          </ThemeProvider>,
        ),
      );
      await settle();
      return getComputedStyle(document.querySelector(".MuiLink-root")!).color;
    };
    expect(getContrastRatio(await colorOn("light"), "#fff")).toBeGreaterThan(4.5);
    expect(getContrastRatio(await colorOn("dark"), "#121212")).toBeGreaterThanOrEqual(4.5);
  });

  it("speaks the language of the application, with its names for keys and values", async () => {
    const { tools } = usersBackend();
    await start(
      `root = AppShell("App", [NavItem("Leute", @Go(list))], @Outlet(list), null, null, "de", {name: "Name", role: "Rolle", spent: "Umsatz", active: "aktiv"})
list = Page("Leute", [DataTable(users.rows, ["name", "role:tag", "spent:EUR", "email=Post"], $id, @Go(add)), Text("2026-03-01")])
add = Page("Neu", [RecordForm($draft, ["name*", "role:active|blocked", "email:email"], [Button("Sichern", @Run(create)), ConfirmButton("Weg", @Back())])])
users = Query("users", {}, {rows: []})
create = Mutation("create", $draft)`,
      tools,
    );
    const heads = [...document.querySelectorAll("[role=columnheader]")].map((e) => e.textContent);
    expect(heads).toEqual(["Name", "Rolle", "Umsatz", "Post"]);
    expect(text()).toContain("aktiv");
    expect(text()).toMatch(/5,00\s€/);
    expect(text()).toContain("01.03.2026");

    const cell = document.querySelector<HTMLElement>("[role=gridcell]")!;
    await act(async () => cell.click());
    await settle();
    await type("email", "x");
    await click("Sichern");
    expect(errorsShown()).toEqual(["Bitte ausfüllen", "Bitte eine gültige E-Mail-Adresse angeben"]);
    await click("Weg");
    expect(text("[role=dialog]")).toContain("Das lässt sich nicht rückgängig machen.Abbrechen");
    await click("Abbrechen");
    await click("Zurück");
    expect(text()).toContain("Leute");
  });

  it("checks the fields of a dialog and of a step also without a Form around them", async () => {
    const saved: Args[] = [];
    await start(
      `$open = true
$name = ""
$why = ""
root = Stack([Stepper([Step("One", [TextField("Name*", $name)]), Step("Two", [Text("Second")])]), Dialog("Why", $open, [TextField("Reason*", $why)], [Button("Send", Action([@Run(send), @Set($open, false)]))])])
send = Mutation("send", {why: $why})`,
      { send: async (args) => void saved.push(args) },
    );
    await click("Send");
    expect(errorsShown()).toEqual(["This field is required"]);
    await type("reason", "ill");
    await click("Send");
    expect(saved).toEqual([{ why: "ill" }]);

    await click("Next");
    expect(text("body")).not.toContain("Second");
    await type("name", "Ada");
    await click("Next");
    expect(text("body")).toContain("Second");
  });

  it("falls back to English texts for a language it does not know", async () => {
    await start(`root = AppShell("App", [], Page("P", [DataTable([], ["a"])]), null, null, "x")`);
    expect(text()).toContain("No entries yet");
  });

  it("renders every prefix of a streamed application", async () => {
    const { tools } = usersBackend();
    for (let i = 0; i < USERS.length; i += 37) {
      await act(async () =>
        root.render(
          <Renderer
            response={USERS.slice(0, i)}
            library={library}
            isStreaming
            toolProvider={tools}
          />,
        ),
      );
    }
    await start(USERS, tools);
    expect(text()).toContain("Ada");
  }, 20_000);
});

describe("the prompt", () => {
  it("has an example that parses without an error, also next to tools", () => {
    const parser = createParser(library.toJSONSchema(), library.root);
    for (const example of promptOptions.examples!) {
      const { meta } = parser.parse(example);
      expect(meta).toMatchObject({ errors: [], unresolved: [], orphaned: [] });
    }
    const prompt = library.prompt({ ...promptOptions, tools: ["list_orders"] });
    expect(prompt).toContain(promptOptions.examples![0]);
  });

  it("names no component that the library lacks", () => {
    const prompt = library.prompt(promptOptions);
    expect(prompt).not.toMatch(/TextContent|CardHeader|FormControl|SelectItem|"secondary"/);
    // The types that signatures name by one word are explained
    for (const name of ["Node", "Field", "Icon", "Color", "Option", "Rules"]) {
      expect(prompt).toMatch(new RegExp(`- (A )?${name} is`));
    }
  });

  it("lists every component once, in a group", () => {
    const grouped = library.componentGroups!.flatMap((group) => group.components);
    expect([...grouped].sort()).toEqual(Object.keys(library.components).sort());
  });
});
