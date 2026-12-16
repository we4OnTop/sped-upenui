"use client";

import Box from "@mui/material/Box";
import { useTheme } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import { BarChart as MuiBarChart } from "@mui/x-charts/BarChart";
import { blueberryTwilightPalette } from "@mui/x-charts/colorPalettes";
import { Gauge as MuiGauge } from "@mui/x-charts/Gauge";
import { LineChart as MuiLineChart } from "@mui/x-charts/LineChart";
import { PieChart as MuiPieChart } from "@mui/x-charts/PieChart";
import { RadarChart as MuiRadarChart } from "@mui/x-charts/RadarChart";
import { ScatterChart as MuiScatterChart } from "@mui/x-charts/ScatterChart";
import { SparkLineChart } from "@mui/x-charts/SparkLineChart";
import { defineComponent, useIsQueryLoading } from "@openuidev/react-lang";
import { useMemo, type ReactNode } from "react";
import { z } from "zod/v4";
import { getPath, parseField, toRows, type Row } from "../lib/fields";
import { named, useFields, useFormat, useLanguage } from "../lib/language";
import { field, rows } from "../lib/schema";
import { Panel } from "../lib/ui";

const HEIGHT = 280;
/** Room for 12.000 or 1,2 Mio. at the left axis. */
const AXIS = 64;
const FAINT_AREA = { "& .MuiLineChart-area": { fillOpacity: 0.25 } };
/** One Field, or a list of them for several series. */
const series = z.union([field, z.array(field)]);
const title = z.string().optional();

/** One series has the main color of the application, several the colors made to be told apart. */
function useColors(count: number) {
  const { palette } = useTheme();
  return count < 2 ? [palette.primary.main] : blueberryTwilightPalette;
}

/** A number, also from data that has it as text. Null leaves a gap in the chart. */
const toNumber = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Short numbers for an axis, e.g. 12K. */
function useAxisNumber() {
  const { locale } = useLanguage();
  return useMemo(() => {
    const compact = new Intl.NumberFormat(locale, { notation: "compact" });
    return (n: number) => compact.format(n);
  }, [locale]);
}

/** The x values and one series of numbers per Field. */
function useSeries(data: Row[], x: unknown, y: unknown) {
  const format = useFormat();
  const { nameOf } = useLanguage();
  const xField = parseField(x);
  return {
    labels: data.map((row) => {
      const value = getPath(row, xField.key);
      return nameOf(String(value)) ?? format(value, xField.type);
    }),
    series: useFields(y).map((f) => ({
      id: f.key,
      label: f.label,
      data: data.map((row) => toNumber(getPath(row, f.key))),
      valueFormatter: (v: number | null) => (v === null ? "–" : format(v, f.type || "number")),
    })),
  };
}

function Frame({
  title,
  empty,
  children,
}: {
  title?: string | undefined;
  empty: boolean;
  children: ReactNode;
}) {
  const isLoading = useIsQueryLoading();
  const { words } = useLanguage();
  return (
    <Panel title={title}>
      {empty ? (
        <Box sx={{ height: HEIGHT, display: "grid", placeItems: "center" }}>
          <Typography variant="body2" color="textSecondary">
            {isLoading ? words.loading : words.noData}
          </Typography>
        </Box>
      ) : (
        <Box sx={{ width: "100%", minWidth: 0 }}>{children}</Box>
      )}
    </Panel>
  );
}

export const BarChart = defineComponent({
  name: "BarChart",
  description: 'BarChart(sales.rows, "month", ["online:EUR", "store:EUR"], "Sales").',
  props: z.object({
    rows,
    x: field,
    y: series,
    title,
    layout: z.enum(["vertical", "horizontal", "stacked"]).optional(),
  }),
  component: ({ props }) => {
    const data = toRows(props.rows);
    const { labels, series } = useSeries(data, props.x, props.y);
    const axisNumber = useAxisNumber();
    const colors = useColors(series.length);
    const horizontal = props.layout === "horizontal";
    const category = { scaleType: "band" as const, data: labels };
    const values = [{ valueFormatter: axisNumber }];
    return (
      <Frame title={props.title} empty={!data.length || !series.length}>
        <MuiBarChart
          height={horizontal ? Math.max(HEIGHT, 60 + labels.length * 28 * series.length) : HEIGHT}
          layout={horizontal ? "horizontal" : "vertical"}
          series={series.map((s) => ({
            ...s,
            ...(props.layout === "stacked" ? { stack: "all" } : {}),
          }))}
          xAxis={horizontal ? values : [category]}
          yAxis={horizontal ? [{ ...category, width: 100 }] : [{ ...values[0], width: AXIS }]}
          grid={horizontal ? { vertical: true } : { horizontal: true }}
          hideLegend={series.length < 2}
          borderRadius={4}
          colors={colors}
        />
      </Frame>
    );
  },
});

export const LineChart = defineComponent({
  name: "LineChart",
  description: "Values over time. area: true fills below the line.",
  props: z.object({ rows, x: field, y: series, title, area: z.boolean().optional() }),
  component: ({ props }) => {
    const data = toRows(props.rows);
    const { labels, series } = useSeries(data, props.x, props.y);
    const axisNumber = useAxisNumber();
    const colors = useColors(series.length);
    return (
      <Frame title={props.title} empty={!data.length || !series.length}>
        <MuiLineChart
          height={HEIGHT}
          series={series.map((s) => ({
            ...s,
            area: props.area === true,
            showMark: labels.length < 15,
            curve: "monotoneX" as const,
          }))}
          xAxis={[{ scaleType: "point", data: labels }]}
          yAxis={[{ valueFormatter: axisNumber, width: AXIS }]}
          grid={{ horizontal: true }}
          hideLegend={series.length < 2}
          colors={colors}
          sx={FAINT_AREA}
        />
      </Frame>
    );
  },
});

export const PieChart = defineComponent({
  name: "PieChart",
  description: "Parts of a whole, as a ring. At most six.",
  props: z.object({ rows, label: field, value: field, title }),
  component: ({ props }) => {
    const data = toRows(props.rows);
    const { labels, series } = useSeries(data, props.label, props.value);
    const values = series[0];
    return (
      <Frame title={props.title} empty={!data.length || !values}>
        <MuiPieChart
          height={HEIGHT}
          series={[
            {
              innerRadius: "55%",
              paddingAngle: 1,
              cornerRadius: 3,
              data: labels.map((label, i) => ({ id: i, label, value: values?.data[i] ?? 0 })),
              valueFormatter: (item) => values?.valueFormatter(item.value) ?? "",
            },
          ]}
        />
      </Frame>
    );
  },
});

export const ScatterChart = defineComponent({
  name: "ScatterChart",
  description: "How two numbers relate. group: the key whose values color the points.",
  props: z.object({ rows, x: field, y: field, title, group: z.string().optional() }),
  component: ({ props }) => {
    const data = toRows(props.rows);
    const axisNumber = useAxisNumber();
    const format = useFormat();
    const { nameOf } = useLanguage();
    const x = named(parseField(props.x), nameOf);
    const y = named(parseField(props.y), nameOf);
    const groups = new Map<string, { id: number; x: number; y: number }[]>();
    data.forEach((row, id) => {
      const [px, py] = [toNumber(getPath(row, x.key)), toNumber(getPath(row, y.key))];
      if (px === null || py === null) return;
      const name = props.group ? format(getPath(row, props.group)) : y.label;
      groups.set(name, [...(groups.get(name) ?? []), { id, x: px, y: py }]);
    });
    const colors = useColors(groups.size);
    return (
      <Frame title={props.title} empty={groups.size === 0}>
        <MuiScatterChart
          height={HEIGHT}
          series={[...groups].map(([label, data]) => ({ id: label, label, data }))}
          xAxis={[{ label: x.label, valueFormatter: axisNumber }]}
          yAxis={[{ label: y.label, valueFormatter: axisNumber }]}
          grid={{ horizontal: true, vertical: true }}
          hideLegend={groups.size < 2}
          colors={colors}
        />
      </Frame>
    );
  },
});

export const RadarChart = defineComponent({
  name: "RadarChart",
  description: "Compares a few things across the same criteria, one row per criterion.",
  props: z.object({ rows, criterion: field, values: series, title }),
  component: ({ props }) => {
    const data = toRows(props.rows);
    const { labels, series } = useSeries(data, props.criterion, props.values);
    const colors = useColors(series.length);
    const max = Math.max(0, ...series.flatMap((s) => s.data.map((v) => v ?? 0)));
    return (
      <Frame title={props.title} empty={!data.length || !series.length}>
        <MuiRadarChart
          height={HEIGHT}
          series={series.map((s) => ({ ...s, data: s.data.map((v) => v ?? 0), fillArea: true }))}
          colors={colors}
          radar={{ metrics: labels, max: max || 1 }}
          hideLegend={series.length < 2}
        />
      </Frame>
    );
  },
});

export const Gauge = defineComponent({
  name: "Gauge",
  description: "One value against its maximum, 100 by default.",
  props: z.object({ value: z.number(), label: z.string().optional(), max: z.number().optional() }),
  component: ({ props }) => {
    const format = useFormat();
    const value = toNumber(props.value) ?? 0;
    const max = toNumber(props.max) || 100;
    return (
      <Box sx={{ textAlign: "center" }}>
        <MuiGauge
          height={160}
          startAngle={-110}
          endAngle={110}
          value={Math.max(0, Math.min(max, value))}
          valueMax={max}
          text={format(value, "number")}
          sx={{ "& .MuiGauge-valueText": { fontSize: 28 } }}
        />
        {props.label ? <Typography variant="body2">{props.label}</Typography> : null}
      </Box>
    );
  },
});

/** The small line in a Kpi. */
export function Spark({ values }: { values: unknown }) {
  const data = (Array.isArray(values) ? values : []).map(toNumber).filter((n) => n !== null);
  const { palette } = useTheme();
  if (data.length < 2) return null;
  return (
    <SparkLineChart
      data={data}
      height={40}
      area
      curve="monotoneX"
      color={palette.primary.main}
      sx={FAINT_AREA}
    />
  );
}
