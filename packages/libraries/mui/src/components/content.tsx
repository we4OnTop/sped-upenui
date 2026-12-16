"use client";

import MuiAlert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import MuiAvatar from "@mui/material/Avatar";
import MuiAvatarGroup from "@mui/material/AvatarGroup";
import MuiBadge from "@mui/material/Badge";
import Box from "@mui/material/Box";
import MuiChip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import LinearProgress from "@mui/material/LinearProgress";
import MuiList from "@mui/material/List";
import MuiListItem from "@mui/material/ListItem";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Paper from "@mui/material/Paper";
import MuiSkeleton from "@mui/material/Skeleton";
import MuiSnackbar from "@mui/material/Snackbar";
import { useTheme } from "@mui/material/styles";
import MuiTooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { SimpleTreeView } from "@mui/x-tree-view/SimpleTreeView";
import { TreeItem as MuiTreeItem } from "@mui/x-tree-view/TreeItem";
import { defineComponent, useStateField } from "@openuidev/react-lang";
import { useId } from "react";
import Markdown_ from "react-markdown";
import remarkGfm from "remark-gfm";
import { z } from "zod/v4";
import { useRunAction } from "../lib/actions";
import { formatValue, isRecord, statusColor, toColor } from "../lib/fields";
import { useFormat, useLanguage, useText } from "../lib/language";
import { bound, color, icon, node, nodes, optionalAction } from "../lib/schema";
import { Column, iconOf, NamedIcon, Panel, Row } from "../lib/ui";

const TEXT = { title: "h5", heading: "h6", body: "body1", small: "body2" } as const;

export const Text = defineComponent({
  name: "Text",
  description: "One paragraph. A Node can also be plain text or a number without Text.",
  props: z.object({
    text: z.union([z.string(), z.number()]),
    variant: z.enum(["title", "heading", "body", "small"]).optional(),
    color: color.optional(),
  }),
  component: ({ props }) => {
    const text = useText();
    const variant = TEXT[props.variant ?? "body"] ?? "body1";
    const tone = toColor(props.color);
    return (
      <Typography
        variant={variant}
        component={variant === "h5" ? "h2" : variant === "h6" ? "h3" : "p"}
        color={tone ?? (props.variant === "small" ? "textSecondary" : "inherit")}
        sx={{ whiteSpace: "pre-line" }}
      >
        {text(props.text)}
      </Typography>
    );
  },
});

/** Text as it is. Null, from data that has not arrived, is nothing. */
const formatText = (text: unknown) =>
  text === null || text === undefined ? "" : isRecord(text) ? formatValue(text) : String(text);

export const Markdown = defineComponent({
  name: "Markdown",
  description: "Longer text with headings, lists, tables or code.",
  props: z.object({ text: z.string() }),
  component: ({ props }) => (
    <Box
      sx={{
        typography: "body1",
        overflowWrap: "anywhere",
        "& > :first-of-type": { mt: 0 },
        "& > :last-child": { mb: 0 },
        "& pre": { p: 2, borderRadius: 1, bgcolor: "action.hover", overflowX: "auto" },
        "& code": { fontFamily: "monospace", fontSize: "0.9em" },
        "& table": { borderCollapse: "collapse" },
        "& th, & td": { border: 1, borderColor: "divider", px: 1.5, py: 0.75, textAlign: "left" },
        "& a": { color: "primary.main" },
        "& img": { maxWidth: "100%" },
        "& blockquote": { m: 0, pl: 2, borderLeft: 4, borderColor: "divider" },
      }}
    >
      <Markdown_
        remarkPlugins={[remarkGfm]}
        components={{ a: ({ node: _node, ...a }) => <a target="_blank" rel="noreferrer" {...a} /> }}
      >
        {formatText(props.text)}
      </Markdown_>
    </Box>
  ),
});

const SEVERITIES = ["info", "success", "warning", "error"] as const;
const severity = z.enum(SEVERITIES);
const toSeverity = (v: unknown) => SEVERITIES.find((s) => s === v) ?? "info";

export const Alert = defineComponent({
  name: "Alert",
  description: "",
  props: z.object({
    text: z.string(),
    severity: severity.optional(),
    title: z.string().optional(),
  }),
  component: ({ props }) => (
    <MuiAlert severity={toSeverity(props.severity)}>
      {props.title ? <AlertTitle>{props.title}</AlertTitle> : null}
      {formatText(props.text)}
    </MuiAlert>
  ),
});

export const Snackbar = defineComponent({
  name: "Snackbar",
  description:
    "A short message at the bottom, e.g. Saved. Put it in root, show it with @Set($open, true); it hides itself.",
  props: z.object({ text: z.string(), open: bound.boolean(), severity: severity.optional() }),
  component: ({ props }) => {
    const field = useStateField("open", props.open);
    const close = () => field.setValue(false);
    return (
      <MuiSnackbar
        open={field.value === true}
        autoHideDuration={4000}
        onClose={(_, reason) => reason !== "clickaway" && close()}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <MuiAlert
          variant="filled"
          severity={toSeverity(props.severity ?? "success")}
          onClose={close}
        >
          {props.text}
        </MuiAlert>
      </MuiSnackbar>
    );
  },
});

export const Chip = defineComponent({
  name: "Chip",
  description:
    "A small label. A status word like paid, pending or failed gets its usual color by itself.",
  props: z.object({
    label: z.union([z.string(), z.number()]),
    color: color.optional(),
    icon: icon.optional(),
    action: optionalAction,
  }),
  component: ({ props }) => {
    const { run } = useRunAction();
    const { nameOf } = useLanguage();
    const label = nameOf(String(props.label)) ?? formatText(props.label);
    return (
      <MuiChip
        size="small"
        label={label}
        color={toColor(props.color) ?? statusColor(props.label) ?? "default"}
        icon={iconOf(props.icon)}
        {...(props.action ? { onClick: () => void run(label, props.action) } : {})}
      />
    );
  },
});

export const Badge = defineComponent({
  name: "Badge",
  description: "A count on the corner of its child.",
  props: z.object({
    child: node,
    count: z.union([z.number(), z.string()]),
    color: color.optional(),
  }),
  component: ({ props, renderNode }) => (
    <MuiBadge badgeContent={props.count} color={toColor(props.color) ?? "error"}>
      {renderNode(props.child)}
    </MuiBadge>
  ),
});

export const Tooltip = defineComponent({
  name: "Tooltip",
  description: "",
  props: z.object({ child: node, text: z.string() }),
  component: ({ props, renderNode }) => (
    <MuiTooltip title={props.text ?? ""}>
      <Box component="span" tabIndex={0} sx={{ display: "inline-flex" }}>
        {renderNode(props.child)}
      </Box>
    </MuiTooltip>
  ),
});

export const Icon = defineComponent({
  name: "Icon",
  description: "",
  props: z.object({ name: icon, color: color.optional() }),
  component: ({ props }) => <NamedIcon name={props.name} color={props.color} fontSize="medium" />,
});

/** The same person has the same color everywhere. */
function NameAvatar({ name, src }: { name: unknown; src?: unknown }) {
  const text = formatText(name).trim();
  const words = text.split(/\s+/);
  const initials = [words[0], words.length > 1 ? words.at(-1) : ""]
    .map((w) => [...(w ?? "")][0] ?? "")
    .join("")
    .toUpperCase();
  const hue = [...text].reduce((sum, c) => (sum * 31 + (c.codePointAt(0) ?? 0)) % 360, 7);
  return (
    <MuiAvatar
      alt={text}
      {...(typeof src === "string" && src ? { src } : {})}
      sx={{ bgcolor: `hsl(${hue} 45% 38%)`, color: "#fff", fontSize: "0.95rem" }}
    >
      {initials}
    </MuiAvatar>
  );
}

export const Avatar = defineComponent({
  name: "Avatar",
  description: "A person's picture, or the initials of the name.",
  props: z.object({ name: z.string(), src: z.string().optional() }),
  component: ({ props }) => <NameAvatar name={props.name} src={props.src} />,
});

export const AvatarGroup = defineComponent({
  name: "AvatarGroup",
  description: "",
  props: z.object({ names: z.array(z.string()) }),
  component: ({ props }) => (
    <MuiAvatarGroup max={5} sx={{ justifyContent: "flex-end" }}>
      {(props.names ?? []).map((name, i) => (
        <NameAvatar key={i} name={name} />
      ))}
    </MuiAvatarGroup>
  ),
});

export const Image = defineComponent({
  name: "Image",
  description: "",
  props: z.object({
    src: z.string(),
    alt: z.string().optional(),
    height: z.number().optional(),
  }),
  component: ({ props }) =>
    props.src ? (
      <Box
        component="img"
        src={props.src}
        alt={props.alt ?? ""}
        loading="lazy"
        sx={{
          display: "block",
          maxWidth: "100%",
          borderRadius: 1,
          ...(props.height ? { width: "100%", height: props.height, objectFit: "cover" } : {}),
        }}
      />
    ) : null,
});

export const Gallery = defineComponent({
  name: "Gallery",
  description: "Pictures in a grid: addresses, or {src, title}.",
  props: z.object({ images: z.array(z.any()) }),
  component: ({ props }) => (
    <Box
      sx={{
        display: "grid",
        gap: 1.5,
        gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))",
      }}
    >
      {(props.images ?? []).map((image, i) => {
        const { src, title } = isRecord(image)
          ? { src: image["src"] ?? image["url"] ?? image["image"], title: image["title"] }
          : { src: image, title: undefined };
        if (typeof src !== "string" || !src) return null;
        return (
          <Box key={i} component="figure" sx={{ m: 0 }}>
            <Box
              component="img"
              src={src}
              alt={formatText(title)}
              loading="lazy"
              sx={{ width: "100%", aspectRatio: "1", objectFit: "cover", borderRadius: 1 }}
            />
            {title ? (
              <Typography component="figcaption" variant="caption" color="textSecondary">
                {formatText(title)}
              </Typography>
            ) : null}
          </Box>
        );
      })}
    </Box>
  ),
});

export const Code = defineComponent({
  name: "Code",
  description: "",
  props: z.object({ code: z.string() }),
  component: ({ props }) => (
    <Box
      component="pre"
      sx={{
        m: 0,
        p: 2,
        borderRadius: 1,
        bgcolor: "action.hover",
        overflowX: "auto",
        fontFamily: "monospace",
        fontSize: "0.85rem",
      }}
    >
      <code>{formatText(props.code)}</code>
    </Box>
  ),
});

export const Progress = defineComponent({
  name: "Progress",
  description: "A bar from 0 to 100. Without a value it runs until the content replaces it.",
  props: z.object({
    value: z.number().optional(),
    label: z.string().optional(),
    color: color.optional(),
  }),
  component: ({ props }) => {
    const labelId = useId();
    const known = typeof props.value === "number" && Number.isFinite(props.value);
    const value = known ? Math.max(0, Math.min(100, props.value as number)) : 0;
    return (
      <Box>
        {props.label || known ? (
          <Box sx={{ display: "flex", justifyContent: "space-between", mb: 0.5 }}>
            <Typography variant="body2" id={labelId}>
              {props.label}
            </Typography>
            {known ? <Typography variant="body2">{Math.round(value)}%</Typography> : null}
          </Box>
        ) : null}
        <LinearProgress
          aria-labelledby={labelId}
          variant={known ? "determinate" : "indeterminate"}
          value={value}
          color={toColor(props.color) ?? "primary"}
          sx={{ height: 8, borderRadius: 4 }}
        />
      </Box>
    );
  },
});

export const Loading = defineComponent({
  name: "Loading",
  description:
    "A placeholder while something loads: lines of text, or a spinner. Tables and charts bring their own.",
  props: z.object({ kind: z.enum(["lines", "spinner"]).optional() }),
  component: ({ props }) =>
    props.kind === "spinner" ? (
      <Box sx={{ display: "flex", justifyContent: "center", p: 3 }}>
        <CircularProgress aria-label="Loading" />
      </Box>
    ) : (
      <Box role="status" aria-label="Loading">
        <MuiSkeleton width="60%" />
        <MuiSkeleton />
        <MuiSkeleton width="85%" />
      </Box>
    ),
});

export const EmptyState = defineComponent({
  name: "EmptyState",
  description: "What to show instead of an empty list, with a button that starts the first entry.",
  props: z.object({
    title: z.string(),
    text: z.string().optional(),
    icon: icon.optional(),
    button: node.optional(),
  }),
  component: ({ props, renderNode }) => (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        textAlign: "center",
        gap: 1,
        py: 5,
        px: 2,
      }}
    >
      <NamedIcon name={props.icon ?? "Inventory"} sx={{ fontSize: 48, color: "text.disabled" }} />
      <Typography variant="h6" component="p">
        {props.title}
      </Typography>
      {props.text ? <Typography color="textSecondary">{props.text}</Typography> : null}
      {props.button ? <Box sx={{ mt: 1 }}>{renderNode(props.button)}</Box> : null}
    </Box>
  ),
});

export const ListItem = defineComponent({
  name: "ListItem",
  description: "end: what stands on the right, e.g. a Chip or a Button.",
  props: z.object({
    title: z.string(),
    subtitle: z.string().optional(),
    icon: icon.optional(),
    action: optionalAction,
    end: node.optional(),
  }),
  component: ({ props, renderNode }) => {
    const { run } = useRunAction();
    const glyph = iconOf(props.icon);
    const text = useText();
    const title = text(props.title);
    const body = (
      <>
        {glyph ? <ListItemIcon sx={{ minWidth: 40 }}>{glyph}</ListItemIcon> : null}
        <ListItemText
          primary={title}
          secondary={props.subtitle ? text(props.subtitle) : undefined}
        />
      </>
    );
    return (
      <MuiListItem disablePadding={!!props.action} divider sx={{ gap: 1 }}>
        {props.action ? (
          <ListItemButton onClick={() => void run(title, props.action)}>{body}</ListItemButton>
        ) : (
          body
        )}
        {props.end ? <Box sx={{ flexShrink: 0, pr: 1 }}>{renderNode(props.end)}</Box> : null}
      </MuiListItem>
    );
  },
});

export const List = defineComponent({
  name: "List",
  description: "Entries below each other. A title gives it its own card.",
  props: z.object({ items: z.array(ListItem.ref), title: z.string().optional() }),
  component: ({ props, renderNode }) => (
    <Panel title={props.title}>
      <MuiList disablePadding>{renderNode(props.items)}</MuiList>
    </Panel>
  ),
});

export const TimelineItem = defineComponent({
  name: "TimelineItem",
  description: "",
  props: z.object({
    title: z.string(),
    time: z.string().optional(),
    text: z.string().optional(),
    icon: icon.optional(),
    color: color.optional(),
  }),
  component: ({ props }) => {
    const { palette } = useTheme();
    const format = useFormat();
    const tone = palette[toColor(props.color) ?? statusColor(props.title) ?? "primary"];
    const glyph = iconOf(props.icon, { sx: { fontSize: 16 } });
    const size = glyph ? 28 : 14;
    return (
      <Box
        component="li"
        sx={{
          display: "flex",
          gap: 2,
          "&:last-of-type .timeline-line": { display: "none" },
        }}
      >
        <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", width: 28 }}>
          <Box
            sx={{
              width: size,
              height: size,
              my: glyph ? 0 : 0.6,
              flexShrink: 0,
              borderRadius: "50%",
              display: "grid",
              placeItems: "center",
              bgcolor: tone.main,
              color: tone.contrastText,
            }}
          >
            {glyph}
          </Box>
          <Box className="timeline-line" sx={{ width: 2, flex: 1, bgcolor: "divider", my: 0.5 }} />
        </Box>
        <Box sx={{ pb: 2.5, minWidth: 0 }}>
          <Typography sx={{ fontWeight: 500 }}>{formatText(props.title)}</Typography>
          {props.time ? (
            <Typography variant="caption" color="textSecondary">
              {format(props.time)}
            </Typography>
          ) : null}
          {props.text ? <Typography variant="body2">{formatText(props.text)}</Typography> : null}
        </Box>
      </Box>
    );
  },
});

export const Timeline = defineComponent({
  name: "Timeline",
  description: "Events in order, e.g. the history of an order. A title gives it its own card.",
  props: z.object({ items: z.array(TimelineItem.ref), title: z.string().optional() }),
  component: ({ props, renderNode }) => (
    <Panel title={props.title}>
      <Box component="ol" sx={{ listStyle: "none", m: 0, p: 0 }}>
        {renderNode(props.items)}
      </Box>
    </Panel>
  ),
});

export const TreeItem = defineComponent({
  name: "TreeItem",
  description: "children: more TreeItems.",
  props: z.object({ label: z.string(), children: nodes.optional(), action: optionalAction }),
  component: ({ props, renderNode }) => {
    const { run } = useRunAction();
    const id = useId();
    return (
      <MuiTreeItem
        itemId={id}
        label={formatText(props.label)}
        onClick={(e) => {
          if (!props.action) return;
          e.stopPropagation();
          void run(props.label, props.action);
        }}
      >
        {props.children?.length ? renderNode(props.children) : null}
      </MuiTreeItem>
    );
  },
});

export const TreeView = defineComponent({
  name: "TreeView",
  description: "Things inside things, e.g. folders or categories.",
  props: z.object({ items: z.array(TreeItem.ref) }),
  component: ({ props, renderNode }) => <SimpleTreeView>{renderNode(props.items)}</SimpleTreeView>,
});

export const Quote = defineComponent({
  name: "Quote",
  description: "What somebody said, e.g. a review.",
  props: z.object({ text: z.string(), author: z.string().optional() }),
  component: ({ props }) => (
    <Paper component="blockquote" variant="outlined" sx={{ m: 0, p: 2 }}>
      <Column gap={1}>
        <Typography sx={{ fontStyle: "italic" }}>{formatText(props.text)}</Typography>
        {props.author ? (
          <Row>
            <NameAvatar name={props.author} />
            <Typography variant="body2">{formatText(props.author)}</Typography>
          </Row>
        ) : null}
      </Column>
    </Paper>
  ),
});
