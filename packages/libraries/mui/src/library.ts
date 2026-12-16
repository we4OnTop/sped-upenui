import { createLibrary, type ComponentGroup, type PromptOptions } from "@openuidev/react-lang";
import * as actions from "./components/actions";
import * as app from "./components/app";
import * as charts from "./components/charts";
import * as content from "./components/content";
import * as data from "./components/data";
import * as forms from "./components/forms";
import * as layout from "./components/layout";
import { COLORS } from "./lib/fields";
import { ICON_NAMES } from "./lib/icons";

/** The components of the library, by the group the prompt lists them in. */
const groups = {
  Application: [app.AppShell, app.NavItem, app.Page, app.Breadcrumbs],
  Records: [
    data.DataTable,
    data.Column,
    data.Details,
    forms.RecordForm,
    data.Board,
    data.Kpi,
    data.SearchField,
    data.Pagination,
  ],
  Actions: [
    actions.Button,
    actions.ConfirmButton,
    actions.IconButton,
    actions.Link,
    actions.Menu,
    actions.MenuItem,
    actions.Fab,
  ],
  Layout: [
    layout.Stack,
    layout.Grid,
    layout.Card,
    layout.Tabs,
    layout.Tab,
    layout.Accordion,
    layout.AccordionItem,
    layout.Stepper,
    layout.Step,
    layout.Dialog,
    layout.Drawer,
    layout.Divider,
  ],
  Content: [
    content.Text,
    content.Markdown,
    content.List,
    content.ListItem,
    content.Timeline,
    content.TimelineItem,
    content.TreeView,
    content.TreeItem,
    content.Chip,
    content.Badge,
    content.Avatar,
    content.AvatarGroup,
    content.Icon,
    content.Image,
    content.Gallery,
    content.Quote,
    content.Code,
    content.Tooltip,
  ],
  Feedback: [
    content.Alert,
    content.Snackbar,
    content.EmptyState,
    content.Progress,
    content.Loading,
  ],
  Forms: [
    forms.Form,
    forms.TextField,
    forms.Select,
    forms.Autocomplete,
    forms.RadioGroup,
    forms.CheckboxGroup,
    forms.Checkbox,
    forms.Switch,
    forms.ToggleButtons,
    forms.Slider,
    forms.Rating,
    forms.FileField,
  ],
  Charts: [
    charts.BarChart,
    charts.LineChart,
    charts.PieChart,
    charts.ScatterChart,
    charts.RadarChart,
    charts.Gauge,
  ],
};

const notes: Partial<Record<keyof typeof groups, string[]>> = {
  Application: [
    "- Node is any component, text or number.",
    `- Color is one of ${COLORS.join(", ")}.`,
    `- Icon is one of ${ICON_NAMES.join(", ")}.`,
    "- Every screen is a Page. Only a program without screens has a Page, Card or Stack as root instead of AppShell.",
  ],
  Records: [
    '- A Field is text: "key", "key:type" or "key:type=Label". The label comes from the key ("createdAt" reads Created at) or from the labels of AppShell. A dot reads nested data: "customer.name".',
    '- Types to show: number, percent, date, datetime, tag, bool, link, email, image, or a currency code like EUR. Without a type, numbers, dates and true/false are recognized. "tag" colors common status words.',
    '- Types to edit, in a RecordForm: also multiline, password, tel, url, time, rating, and "a|b|c" for a choice. A * after the key requires the field.',
    '- Show money and dates with Kpi, Details or a Field: joined into text they stay raw, e.g. 1145.5. A computed value can be a record: Details({net: $a * 2}, ["net:EUR"]).',
    "- Prefer DataTable, Details, RecordForm and Board to building the same from Stack, Text and TextField: they are far shorter.",
  ],
  Forms: [
    '- A label that ends in * requires the field: "Name*". The types email and url check themselves.',
    "- Rules is {min, max, minLength, maxLength, pattern}.",
    '- Option is text, {value, label}, or a row with id and name: Select("Customer", customers.rows, $customerId).',
    "- Outside a form, bind the value to a $variable. In a Form whose button sends to the assistant it can be left out.",
  ],
  Charts: [
    "- x, label and criterion are the Field of the category, y and values the Field of the numbers, or a list of them for several series. A title gives a chart its own card.",
  ],
};

const componentGroups: ComponentGroup[] = Object.entries(groups).map(([name, components]) => ({
  name,
  components: components.map((c) => c.name),
  ...(notes[name as keyof typeof groups] ? { notes: notes[name as keyof typeof groups]! } : {}),
}));

/** A whole application with Material UI. Wrap the Renderer in your own ThemeProvider to theme it. */
export const library = createLibrary({
  id: "mui",
  root: "AppShell",
  components: Object.values(groups).flat(),
  componentGroups,
});

const EXAMPLE = `root = AppShell("Order Desk", [NavItem("Overview", @Go(home), "Dashboard"), NavItem("Orders", @Go(list), "Receipt")], @Outlet(home))
home = Page("Overview", [Grid([Kpi("Revenue", @Sum(orders.rows.total), "EUR"), Kpi("Orders", @Count(orders.rows))]), BarChart(orders.rows, "customer", "total:EUR", "Revenue by customer")])
list = Page("Orders", [DataTable(orders.rows, ["id", "customer", "total:EUR", "status:tag"], $id, @Go(detail))], [Button("New order", @Go(add), "contained", "Add")])
detail = Page("Order " + $id, [Details(order, ["customer", "total:EUR", "status:tag", "createdAt"], "Order")], [Button("Edit", @Go(edit), "outlined"), ConfirmButton("Delete", Action([@Run(remove), @Back()]))])
add = Page("New order", [Editor("Create order", create)])
edit = Page("Edit order", [Editor("Save", save, order)])
Editor(label, mutation, record) = RecordForm($draft, ["customer*", "email*:email", "total*:EUR", "status:open|shipped"], [Button(label, Action([@Run(mutation), @Reset($draft), @Back()]))], record, "Order")
orders = Query("list_orders", {}, {rows: []})
order = Query("get_order", {id: $id}, {})
create = Mutation("create_order", $draft)
save = Mutation("update_order", $draft)
remove = Mutation("delete_order", {id: $id})`;

/** Options for `library.prompt(...)`: whole applications, with an example of one. */
export const promptOptions: PromptOptions = {
  appMode: true,
  toolCalls: true,
  examples: [EXAMPLE],
};
