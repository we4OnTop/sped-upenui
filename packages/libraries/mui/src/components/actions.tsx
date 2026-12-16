"use client";

import MuiButton from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import MuiFab from "@mui/material/Fab";
import MuiIconButton from "@mui/material/IconButton";
import MuiLink from "@mui/material/Link";
import ListItemIcon from "@mui/material/ListItemIcon";
import MuiMenu from "@mui/material/Menu";
import MuiMenuItem from "@mui/material/MenuItem";
import MuiTooltip from "@mui/material/Tooltip";
import { defineComponent, useIsStreaming } from "@openuidev/react-lang";
import { useId, useState } from "react";
import { z } from "zod/v4";
import { useRunAction } from "../lib/actions";
import { toColor } from "../lib/fields";
import { findIcon } from "../lib/icons";
import { useLanguage } from "../lib/language";
import { color, icon, optionalAction } from "../lib/schema";
import { iconOf, NamedIcon } from "../lib/ui";

const VARIANTS = ["contained", "outlined", "text"] as const;
const variant = z.enum(VARIANTS);

export const Button = defineComponent({
  name: "Button",
  description:
    "contained is the default and the main button: in a Form it checks the fields before it saves or sends.",
  props: z.object({
    label: z.string(),
    action: optionalAction,
    variant: variant.optional(),
    icon: icon.optional(),
    color: color.optional(),
  }),
  component: ({ props }) => {
    const { run, pending } = useRunAction();
    const isStreaming = useIsStreaming();
    const look = VARIANTS.find((v) => v === props.variant) ?? "contained";
    return (
      <MuiButton
        variant={look}
        color={toColor(props.color) ?? "primary"}
        startIcon={iconOf(props.icon)}
        loading={pending}
        disabled={isStreaming}
        onClick={() => void run(props.label, props.action, look === "contained")}
      >
        {props.label}
      </MuiButton>
    );
  },
});

export const ConfirmButton = defineComponent({
  name: "ConfirmButton",
  description: "A button that asks before it runs its action. Use it to delete.",
  props: z.object({
    label: z.string(),
    action: optionalAction,
    question: z.string().optional(),
    icon: icon.optional(),
  }),
  component: ({ props }) => {
    const [open, setOpen] = useState(false);
    const { run, pending } = useRunAction();
    const isStreaming = useIsStreaming();
    const titleId = useId();
    const { words } = useLanguage();
    return (
      <>
        <MuiButton
          color="error"
          startIcon={iconOf(props.icon)}
          disabled={isStreaming}
          onClick={() => setOpen(true)}
        >
          {props.label}
        </MuiButton>
        <Dialog open={open} onClose={() => setOpen(false)} aria-labelledby={titleId} maxWidth="xs">
          <DialogTitle id={titleId}>{props.label}?</DialogTitle>
          <DialogContent>
            <DialogContentText>{props.question || words.confirm}</DialogContentText>
          </DialogContent>
          <DialogActions>
            <MuiButton onClick={() => setOpen(false)}>{words.cancel}</MuiButton>
            <MuiButton
              variant="contained"
              color="error"
              loading={pending}
              onClick={() => void run(props.label, props.action).then(() => setOpen(false))}
            >
              {props.label}
            </MuiButton>
          </DialogActions>
        </Dialog>
      </>
    );
  },
});

export const IconButton = defineComponent({
  name: "IconButton",
  description: "A small button with only an icon. label: what it does, shown on hover.",
  props: z.object({
    icon: icon,
    action: optionalAction,
    label: z.string().optional(),
    color: color.optional(),
  }),
  component: ({ props }) => {
    const { run, pending } = useRunAction();
    const isStreaming = useIsStreaming();
    const label = props.label || props.icon;
    return (
      <MuiTooltip title={label ?? ""}>
        <span>
          <MuiIconButton
            aria-label={label}
            color={toColor(props.color) ?? "inherit"}
            loading={pending}
            disabled={isStreaming}
            onClick={() => void run(label ?? "", props.action)}
          >
            {findIcon(props.icon) ? <NamedIcon name={props.icon} /> : label}
          </MuiIconButton>
        </span>
      </MuiTooltip>
    );
  },
});

export const MenuItem = defineComponent({
  name: "MenuItem",
  description: "",
  props: z.object({ label: z.string(), action: optionalAction, icon: icon.optional() }),
  component: ({ props }) => {
    const { run } = useRunAction();
    const glyph = iconOf(props.icon);
    return (
      <MuiMenuItem onClick={() => void run(props.label, props.action)}>
        {glyph ? <ListItemIcon>{glyph}</ListItemIcon> : null}
        {props.label}
      </MuiMenuItem>
    );
  },
});

export const Menu = defineComponent({
  name: "Menu",
  description: 'A button that opens a list of actions. With label "" only the icon shows.',
  props: z.object({ label: z.string(), items: z.array(MenuItem.ref), icon: icon.optional() }),
  component: ({ props, renderNode }) => {
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);
    const open = !!anchor;
    const shared = {
      "aria-haspopup": "menu" as const,
      "aria-expanded": open,
      onClick: (e: React.MouseEvent<HTMLElement>) => setAnchor(e.currentTarget),
    };
    return (
      <>
        {props.label ? (
          <MuiButton variant="outlined" startIcon={iconOf(props.icon)} {...shared}>
            {props.label}
          </MuiButton>
        ) : (
          <MuiIconButton aria-label="More" color="inherit" {...shared}>
            <NamedIcon name={findIcon(props.icon) ? props.icon : "MoreVert"} />
          </MuiIconButton>
        )}
        <MuiMenu
          anchorEl={anchor}
          open={open}
          onClose={() => setAnchor(null)}
          onClick={() => setAnchor(null)}
        >
          {renderNode(props.items)}
        </MuiMenu>
      </>
    );
  },
});

export const Fab = defineComponent({
  name: "Fab",
  description: "The round button in the corner for a screen's one main action.",
  props: z.object({ icon: icon, action: optionalAction, label: z.string().optional() }),
  component: ({ props }) => {
    const { run } = useRunAction();
    const isStreaming = useIsStreaming();
    const label = props.label ?? "";
    const glyph = iconOf(props.icon) ?? iconOf("Add");
    return (
      <MuiFab
        color="primary"
        variant={label ? "extended" : "circular"}
        aria-label={label || String(props.icon)}
        disabled={isStreaming}
        onClick={() => void run(label || String(props.icon), props.action)}
        sx={{ position: "fixed", right: 24, bottom: 24, gap: 1 }}
      >
        {glyph}
        {label}
      </MuiFab>
    );
  },
});

export const Link = defineComponent({
  name: "Link",
  description: "Text to click, e.g. Link(o.customer, @Go(customer, {id: o.customerId})).",
  props: z.object({ label: z.string(), action: optionalAction }),
  component: ({ props }) => {
    const { run } = useRunAction();
    return (
      <MuiLink
        component="button"
        type="button"
        variant="body2"
        sx={{ verticalAlign: "baseline" }}
        onClick={() => void run(props.label, props.action)}
      >
        {props.label}
      </MuiLink>
    );
  },
});
