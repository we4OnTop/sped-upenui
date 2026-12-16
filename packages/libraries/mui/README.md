# @openuidev/mui-library

An OpenUI component library on [Material UI](https://mui.com/material-ui/) for whole applications: an app shell, data tables, forms, boards and charts that a model composes in very few tokens. It uses only the MIT-licensed packages of MUI.

## Install

```sh
pnpm add @openuidev/mui-library @openuidev/react-lang @mui/material @emotion/react @emotion/styled
```

## Usage

Generate the system prompt with the CLI from a file that re-exports the library:

```ts
// src/library.ts
export { library, promptOptions } from "@openuidev/mui-library";
```

```sh
npx @openuidev/cli generate src/library.ts --out src/generated/system-prompt.txt
```

Or build it in code, with the tools of your application: `library.prompt({ ...promptOptions, tools })`.

Then render the response:

```tsx
import { library } from "@openuidev/mui-library";
import { Renderer } from "@openuidev/react-lang";

<Renderer response={program} library={library} toolProvider={tools} isStreaming={isStreaming} />;
```

The components take the theme of the `ThemeProvider` around them, light or dark, and MUI's default theme without one. A program can set its own main color: `AppShell("Order Desk", nav, @Outlet(home), null, "#00695c")`.

## An application

```openui-lang
root = AppShell("Team", [NavItem("People", @Go(list), "People")], @Outlet(list))
list = Page("People", [DataTable(users.rows, ["name", "role:tag", "joined:date"], $id, @Go(edit))], [Button("Add", @Go(add), "contained", "Add")])
add = Page("New person", [Editor(create)])
edit = Page("Edit person", [Editor(save, user)])
Editor(run, record) = RecordForm($draft, ["name*", "email*:email", "role:admin|member"], [Button("Save", Action([@Run(run), @Reset($draft), @Back()]))], record)
users = Query("list_users", {}, {rows: []})
user = Query("get_user", {id: $id}, {})
create = Mutation("create_user", $draft)
save = Mutation("save_user", $draft)
```

A click on a row stores its `id` in `$id` and opens the form, which the loaded record fills. `Page` adds the arrow back on screens the menu does not lead to.

## Components

| Group       | Components                                                                                                                                                                                   |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Application | `AppShell`, `NavItem`, `Page`, `Breadcrumbs`                                                                                                                                                 |
| Records     | `DataTable`, `Column`, `Details`, `RecordForm`, `Board`, `Kpi`, `SearchField`, `Pagination`                                                                                                  |
| Actions     | `Button`, `ConfirmButton`, `IconButton`, `Link`, `Menu`, `MenuItem`, `Fab`                                                                                                                   |
| Layout      | `Stack`, `Grid`, `Card`, `Tabs`, `Tab`, `Accordion`, `AccordionItem`, `Stepper`, `Step`, `Dialog`, `Drawer`, `Divider`                                                                       |
| Content     | `Text`, `Markdown`, `List`, `ListItem`, `Timeline`, `TimelineItem`, `TreeView`, `TreeItem`, `Chip`, `Badge`, `Avatar`, `AvatarGroup`, `Icon`, `Image`, `Gallery`, `Quote`, `Code`, `Tooltip` |
| Feedback    | `Alert`, `Snackbar`, `EmptyState`, `Progress`, `Loading`                                                                                                                                     |
| Forms       | `Form`, `TextField`, `Select`, `Autocomplete`, `RadioGroup`, `CheckboxGroup`, `Checkbox`, `Switch`, `ToggleButtons`, `Slider`, `Rating`, `FileField`                                         |
| Charts      | `BarChart`, `LineChart`, `PieChart`, `ScatterChart`, `RadarChart`, `Gauge`                                                                                                                   |

Icons are named as in Material Icons. About 130 of them are included, so that an application does not ship thousands.

## Fields

Tables, forms, details, boards and charts describe a value of a record with one short text:

| Field                   | Meaning                                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------------------------- |
| `"customer"`            | The key. Its label is "Customer", and numbers, dates and true/false are recognized                            |
| `"customer.name"`       | Nested data                                                                                                   |
| `"total:EUR"`           | Shown as money. Other types: `number`, `percent`, `date`, `datetime`, `tag`, `bool`, `link`, `email`, `image` |
| `"email*:email"`        | A required email field in a form                                                                              |
| `"role:admin\|member"`  | A choice                                                                                                      |
| `"qty:number=Quantity"` | Its own label                                                                                                 |
