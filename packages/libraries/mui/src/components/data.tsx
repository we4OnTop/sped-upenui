"use client";

import Box from "@mui/material/Box";
import MuiCard from "@mui/material/Card";
import CardActionArea from "@mui/material/CardActionArea";
import CardContent from "@mui/material/CardContent";
import Chip from "@mui/material/Chip";
import InputAdornment from "@mui/material/InputAdornment";
import LinearProgress from "@mui/material/LinearProgress";
import MuiPagination from "@mui/material/Pagination";
import Paper from "@mui/material/Paper";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { DataGrid, type GridColDef } from "@mui/x-data-grid";
import {
  defineComponent,
  useIsQueryLoading,
  useStateField,
  type ElementNode,
} from "@openuidev/react-lang";
import { useEffect, useRef, useState } from "react";
import { z } from "zod/v4";
import { useRunAction } from "../lib/actions";
import {
  fieldsOf,
  getPath,
  humanize,
  isNumeric,
  isRecord,
  parseField,
  statusColor,
  toRows,
  type Row as DataRow,
  type FieldSpec,
} from "../lib/fields";
import { named, useFields, useFormat, useLanguage } from "../lib/language";
import { bound, field, icon, nodes, optionalAction, row, rows } from "../lib/schema";
import { Header, NamedIcon, Panel, Row, Value } from "../lib/ui";
import { Spark } from "./charts";
import { elements } from "./layout";

/** What `$id` becomes when a row is picked. */
const idOf = (row: DataRow): unknown => row["id"] ?? row["_id"] ?? row["key"] ?? null;

const isEmpty = (value: unknown) => value === null || value === undefined || value === "";

// ─── DataTable ──────────────────────────────────────────────────────────────

export const Column = defineComponent({
  name: "Column",
  description:
    'A table column with components in it: Column("Owner", @Each(rows, "r", Avatar(r.owner))). Only for what a Field cannot show.',
  props: z.object({ label: z.string(), cells: nodes }),
  component: () => null,
});

interface GridRow {
  index: number;
  data: DataRow;
}

type Format = ReturnType<typeof useFormat>;

/** Whether a row holds the searched text in a field the table shows. */
const matches = (row: DataRow, fields: FieldSpec[], text: string, format: Format) =>
  fields.some((f) => {
    const value = getPath(row, f.key);
    return [format(value, f.type), String(value ?? "")].some((shown) =>
      shown.toLowerCase().includes(text),
    );
  });

/** Wide columns get more of the space, and none gets too little to read. */
function widthOf(f: FieldSpec, values: unknown[], format: Format) {
  const lengths = values.slice(0, 50).map((v) => format(v, f.type).length);
  const minWidth = Math.max(90, Math.min(220, Math.max(f.label.length + 4, ...lengths) * 8 + 28));
  return { minWidth, flex: minWidth };
}

function fieldColumn(
  f: FieldSpec,
  position: number,
  data: DataRow[],
  format: Format,
): GridColDef<GridRow> {
  const values = data.map((row) => getPath(row, f.key));
  const sample = values.find((v) => !isEmpty(v));
  const numeric = isNumeric(f.type) || (!f.type && typeof sample === "number" && f.key !== "id");
  return {
    field: `${f.key}#${position}`,
    headerName: f.label,
    type: numeric ? "number" : "string",
    ...widthOf(f, values, format),
    valueGetter: (_: unknown, row: GridRow) => {
      const value = getPath(row.data, f.key);
      return numeric ? (isEmpty(value) ? null : Number(value)) : value;
    },
    renderCell: ({ row }) => <Value value={getPath(row.data, f.key)} type={f.type} />,
  };
}

/** The space the buttons of a row need: the grid cannot measure them. */
const buttonsWidth = (buttons: ElementNode[]) =>
  buttons.reduce((sum, { typeName, props }) => {
    const label = String(props["label"] ?? "");
    const isIcon = typeName === "IconButton" || (typeName === "Menu" && !label);
    return sum + (isIcon ? 40 : Math.max(64, 20 + label.length * 9));
  }, 20);

export const DataTable = defineComponent({
  name: "DataTable",
  description:
    'The table for records, in its own card, with sorting, pages and (over ten rows) a search box: DataTable(orders.rows, ["id", "customer", "total:EUR", "status:tag"], $id, @Go(order), "Orders"). A click on a row stores its id in selected, then runs rowAction. rowActions: buttons in every row; they store the id first too, so their action reads $id.',
  props: z.object({
    rows,
    columns: z.array(z.union([field, Column.ref])),
    selected: bound.any(),
    rowAction: optionalAction,
    title: z.string().optional(),
    toolbar: nodes.optional(),
    rowActions: nodes.optional(),
  }),
  component: ({ props, renderNode }) => {
    const { run } = useRunAction();
    const isLoading = useIsQueryLoading();
    const selected = useStateField("selected", props.selected);
    const [search, setSearch] = useState("");

    const data = toRows(props.rows);
    const specs: unknown[] = Array.isArray(props.columns) ? props.columns : [];
    const fields = useFields(specs);
    const format = useFormat();
    const { words, nameOf } = useLanguage();
    const text = search.trim().toLowerCase();
    const visible: GridRow[] = data
      .map((row, index) => ({ index, data: row }))
      .filter((row) => !text || matches(row.data, fields, text, format));

    const pick = (row: DataRow) => {
      const id = idOf(row);
      if (selected.isReactive && !Object.is(selected.value, id)) selected.setValue(id);
    };
    const open = (row: DataRow) => {
      pick(row);
      if (props.rowAction) void run(String(idOf(row) ?? "Open"), props.rowAction);
    };
    const clickable = !!props.rowAction || selected.isReactive;

    const columns = specs.flatMap((spec, i): GridColDef<GridRow>[] => {
      if (typeof spec === "string") {
        return spec.trim() ? [fieldColumn(named(parseField(spec), nameOf), i, data, format)] : [];
      }
      const [column] = elements([spec]);
      if (!column) return [];
      const cells = column.props["cells"];
      return [
        {
          field: `column#${i}`,
          headerName: String(column.props["label"] ?? ""),
          sortable: false,
          minWidth: 120,
          flex: 120,
          renderCell: ({ row }) => renderNode(Array.isArray(cells) ? cells[row.index] : null),
        },
      ];
    });
    if (props.rowActions?.length) {
      columns.push({
        field: "actions#",
        headerName: "",
        sortable: false,
        align: "right",
        width: buttonsWidth(elements(props.rowActions)),
        renderCell: ({ row }) => (
          // The id is stored before a button reads it, and the click is not one on the row
          <Box
            onClickCapture={() => pick(row.data)}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
            sx={{ display: "inline-flex", alignItems: "center" }}
          >
            {renderNode(props.rowActions)}
          </Box>
        ),
      });
    }

    const searchable = data.length > 10;
    const hasTools = searchable || !!props.toolbar?.length;
    return (
      <Paper variant="outlined" sx={{ minWidth: 0, overflow: "hidden" }}>
        {props.title || hasTools ? (
          <Box sx={{ p: 2, pb: 1.5 }}>
            <Header
              title={props.title}
              actions={
                hasTools ? (
                  <>
                    {searchable ? (
                      <TextField
                        size="small"
                        type="search"
                        placeholder={words.search}
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        slotProps={{ htmlInput: { "aria-label": words.search } }}
                      />
                    ) : null}
                    {renderNode(props.toolbar)}
                  </>
                ) : undefined
              }
            />
          </Box>
        ) : null}
        <Box sx={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
          <DataGrid<GridRow>
            rows={visible}
            columns={columns}
            getRowId={(row) => row.index}
            aria-label={props.title || "Table"}
            loading={isLoading && data.length === 0}
            hideFooter={visible.length <= 10}
            initialState={{ pagination: { paginationModel: { pageSize: 10 } } }}
            pageSizeOptions={[10, 25, 100]}
            localeText={{ noRowsLabel: text ? words.noMatch : words.noEntries }}
            disableRowSelectionOnClick
            disableColumnMenu
            // A page is at most 100 rows, and cells hold components whose state must survive a scroll
            disableVirtualization
            getRowHeight={() => "auto"}
            getRowClassName={({ row }) =>
              selected.isReactive && !isEmpty(selected.value) && idOf(row.data) === selected.value
                ? "Mui-selected"
                : ""
            }
            onRowClick={({ row }) => clickable && open(row.data)}
            onCellKeyDown={({ row }, e) => {
              if (clickable && e.key === "Enter") open(row.data);
            }}
            sx={{
              border: 0,
              "& .MuiDataGrid-cell": {
                py: 1,
                minHeight: 48,
                display: "flex",
                alignItems: "center",
              },
              // The buttons stay in view when a narrow table scrolls sideways
              "& [data-field='actions#']": {
                position: "sticky",
                right: 0,
                zIndex: 1,
                bgcolor: "var(--DataGrid-t-color-background-base)",
              },
              ...(clickable ? { "& .MuiDataGrid-row": { cursor: "pointer" } } : {}),
            }}
          />
        </Box>
      </Paper>
    );
  },
});

// ─── One record, one number ─────────────────────────────────────────────────

export const Details = defineComponent({
  name: "Details",
  description:
    'The fields of one record with their labels: Details(order, ["customer", "total:EUR", "createdAt"]). Without fields it shows all. A title gives it its own card.',
  props: z.object({
    record: row,
    fields: z.array(field).optional(),
    title: z.string().optional(),
  }),
  component: ({ props }) => {
    const isLoading = useIsQueryLoading();
    const record = isRecord(props.record) ? props.record : {};
    const { nameOf, words } = useLanguage();
    const listed = useFields(props.fields);
    const fields = props.fields?.length ? listed : fieldsOf(record).map((f) => named(f, nameOf));
    return (
      <Panel title={props.title}>
        {isLoading && Object.keys(record).length === 0 ? (
          <LinearProgress aria-label={words.loading} sx={{ mb: 2 }} />
        ) : null}
        <Box
          component="dl"
          sx={{
            m: 0,
            display: "grid",
            gap: 2,
            gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 180px), 1fr))",
          }}
        >
          {fields.map((f, i) => (
            <Box key={i} sx={{ minWidth: 0 }}>
              <Typography component="dt" variant="caption" color="textSecondary">
                {f.label}
              </Typography>
              <Typography component="dd" variant="body2" sx={{ m: 0, overflowWrap: "anywhere" }}>
                <Value value={getPath(record, f.key)} type={f.type} />
              </Typography>
            </Box>
          ))}
        </Box>
      </Panel>
    );
  },
});

export const Kpi = defineComponent({
  name: "Kpi",
  description:
    'One number in its own card: Kpi("Revenue", @Sum(orders.rows.total), "EUR", 12). Put several in a Grid. type: as in a Field. delta: the change in percent. trend: numbers for a small line.',
  props: z.object({
    label: z.string(),
    value: z.any(),
    type: z.string().optional(),
    delta: z.number().optional(),
    icon: icon.optional(),
    trend: z.array(z.number()).optional(),
  }),
  component: ({ props }) => {
    const { value, delta } = props;
    const format = useFormat();
    const type = props.type || (typeof value === "number" ? "number" : "");
    return (
      <MuiCard variant="outlined" sx={{ height: "100%" }}>
        <CardContent sx={{ "&:last-child": { pb: 2 } }}>
          <Box sx={{ display: "flex", justifyContent: "space-between", color: "text.secondary" }}>
            <Typography variant="body2">{props.label}</Typography>
            <NamedIcon name={props.icon} />
          </Box>
          <Box sx={{ display: "flex", alignItems: "baseline", flexWrap: "wrap", gap: 1, mt: 0.5 }}>
            <Typography variant="h5" component="p" sx={{ fontVariantNumeric: "tabular-nums" }}>
              <Value value={value} type={type} />
            </Typography>
            {typeof delta === "number" && Number.isFinite(delta) ? (
              <Typography
                variant="body2"
                component="span"
                sx={{
                  color: delta < 0 ? "error.main" : delta > 0 ? "success.main" : "text.secondary",
                }}
              >
                {delta > 0 ? "+" : ""}
                {format(delta, "percent")}
              </Typography>
            ) : null}
          </Box>
          {props.trend?.length ? <Spark values={props.trend} /> : null}
        </CardContent>
      </MuiCard>
    );
  },
});

// ─── Board ──────────────────────────────────────────────────────────────────

/** A card's fields: the first is its title, the others one line of small text. */
function BoardCard({ card, fields }: { card: DataRow; fields: FieldSpec[] }) {
  const [head, ...rest] = fields;
  const shown = rest.filter((f) => !isEmpty(getPath(card, f.key)));
  return (
    <>
      {head ? (
        <Typography variant="body2" component="div" sx={{ fontWeight: 500 }}>
          <Value value={getPath(card, head.key)} type={head.type} />
        </Typography>
      ) : null}
      {shown.length ? (
        <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1, mt: 0.5 }}>
          {shown.map((f, i) => (
            <Typography
              key={i}
              variant="caption"
              component="span"
              color="textSecondary"
              title={f.label}
            >
              <Value value={getPath(card, f.key)} type={f.type} />
            </Typography>
          ))}
        </Box>
      ) : null}
    </>
  );
}

export const Board = defineComponent({
  name: "Board",
  description:
    'Records as cards, in one column per value of group. The first field is a card\'s title: Board(tasks.rows, "status", ["todo", "doing", "done"], ["title", "owner"], $id, @Go(task), $to, @Run(move)). With target and onMove a card can be dragged: its id goes to selected, the new column to target, then onMove runs.',
  props: z.object({
    rows,
    group: z.string(),
    columns: z.array(z.string()),
    fields: z.array(field),
    selected: bound.any(),
    cardAction: optionalAction,
    target: bound.any(),
    onMove: optionalAction,
  }),
  component: ({ props }) => {
    const { run } = useRunAction();
    const selected = useStateField("selected", props.selected);
    const target = useStateField("target", props.target);
    const [dragged, setDragged] = useState<DataRow | null>(null);
    const [over, setOver] = useState<string | null>(null);
    const data = toRows(props.rows);
    const fields = useFields(props.fields);
    const { nameOf } = useLanguage();
    const titleOf = (group: string) => nameOf(group) ?? humanize(group);
    const groupOf = (r: DataRow) => String(getPath(r, props.group) ?? "");
    // The listed columns, e.g. without the closed ones. Where none fits the data, every value has one
    const listed = [...new Set(props.columns ?? [])].filter(Boolean);
    const fits = !data.length || data.some((r) => listed.includes(groupOf(r)));
    const groups = fits ? listed : [...new Set([...listed, ...data.map(groupOf)])].filter(Boolean);
    const movable = !!props.onMove && target.isReactive && selected.isReactive;

    const stopDrag = () => {
      setDragged(null);
      setOver(null);
    };
    const drop = (group: string) => {
      stopDrag();
      if (!dragged || groupOf(dragged) === group) return;
      selected.setValue(idOf(dragged));
      target.setValue(group);
      void run(`Move to ${group}`, props.onMove);
    };
    const open = (card: DataRow) => {
      if (selected.isReactive) selected.setValue(idOf(card));
      if (props.cardAction) void run("Open", props.cardAction);
    };

    return (
      <Box sx={{ display: "flex", gap: 2, overflowX: "auto", alignItems: "stretch", pb: 1 }}>
        {groups.map((group) => {
          const cards = data.filter((r) => groupOf(r) === group);
          return (
            <Paper
              key={group}
              component="section"
              aria-label={titleOf(group)}
              variant="outlined"
              onDragOver={(e: React.DragEvent) => {
                if (!dragged) return;
                e.preventDefault();
                setOver(group);
              }}
              onDrop={(e: React.DragEvent) => {
                e.preventDefault();
                drop(group);
              }}
              sx={{
                flex: "1 0 240px",
                p: 1.5,
                display: "flex",
                flexDirection: "column",
                gap: 1.5,
                bgcolor: over === group ? "action.selected" : "action.hover",
              }}
            >
              <Row>
                <Chip size="small" label={titleOf(group)} color={statusColor(group) ?? "default"} />
                <Typography variant="body2" color="textSecondary">
                  {cards.length}
                </Typography>
              </Row>
              {cards.map((card, i) => (
                <MuiCard
                  key={String(idOf(card) ?? i)}
                  draggable={movable}
                  onDragStart={(e) => {
                    e.dataTransfer?.setData("text/plain", String(idOf(card) ?? ""));
                    setDragged(card);
                  }}
                  onDragEnd={stopDrag}
                  sx={{ flexShrink: 0, ...(movable ? { cursor: "grab" } : {}) }}
                >
                  {props.cardAction ? (
                    <CardActionArea
                      component="div"
                      onClick={() => open(card)}
                      sx={{ p: 1.5, cursor: "pointer" }}
                    >
                      <BoardCard card={card} fields={fields} />
                    </CardActionArea>
                  ) : (
                    <Box sx={{ p: 1.5 }}>
                      <BoardCard card={card} fields={fields} />
                    </Box>
                  )}
                </MuiCard>
              ))}
            </Paper>
          );
        })}
      </Box>
    );
  },
});

// ─── Data the server pages or searches ──────────────────────────────────────

export const Pagination = defineComponent({
  name: "Pagination",
  description:
    "Pages of data the server delivers page by page: pass $page to the Query. count: how many pages. DataTable has its own.",
  props: z.object({ page: bound.number(), count: z.number() }),
  component: ({ props }) => {
    const page = useStateField("page", props.page);
    return (
      <MuiPagination
        count={Math.max(1, Math.ceil(Number(props.count) || 1))}
        page={Math.max(1, Number(page.value) || 1)}
        onChange={(_, next) => page.setValue(next)}
      />
    );
  },
});

export const SearchField = defineComponent({
  name: "SearchField",
  description:
    "A search box for data the server searches. The text reaches $search once the user pauses: pass that to the Query. DataTable has its own.",
  props: z.object({ value: bound.string(), placeholder: z.string().optional() }),
  component: ({ props }) => {
    const search = useStateField("search", props.value);
    // The typed text, until it is the stored one
    const [typed, setTyped] = useState<string | null>(null);
    const store = useRef(search.setValue);
    store.current = search.setValue;
    useEffect(() => {
      if (typed === null) return undefined;
      const timer = setTimeout(() => {
        store.current(typed);
        setTyped(null);
      }, 300);
      return () => clearTimeout(timer);
    }, [typed]);
    const { words } = useLanguage();
    const placeholder = props.placeholder ?? words.search;
    return (
      <TextField
        size="small"
        type="search"
        placeholder={placeholder}
        value={typed ?? String(search.value ?? "")}
        onChange={(e) => setTyped(e.target.value)}
        slotProps={{
          htmlInput: { "aria-label": placeholder },
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <NamedIcon name="Search" />
              </InputAdornment>
            ),
          },
        }}
      />
    );
  },
});
