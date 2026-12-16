"use client";

import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Chip from "@mui/material/Chip";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import type { SvgIconProps } from "@mui/material/SvgIcon";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import { isNumeric, statusColor, toColor, typeOf } from "./fields";
import { findIcon } from "./icons";
import { useFormat, useLanguage, useText } from "./language";

// Pieces the components share. None of them is a component a program can name.

export function NamedIcon({
  name,
  color,
  ...rest
}: { name: unknown; color?: unknown } & Omit<SvgIconProps, "name" | "color">) {
  const Found = findIcon(name);
  return Found ? <Found fontSize="small" color={toColor(color) ?? "inherit"} {...rest} /> : null;
}

/** The icon, or undefined where it would leave an empty slot. */
export const iconOf = (name: unknown, props?: Omit<SvgIconProps, "name" | "color">) =>
  findIcon(name) ? <NamedIcon name={name} {...props} /> : undefined;

export const Column = ({ children, gap = 2 }: { children: ReactNode; gap?: number }) => (
  <Stack spacing={gap} useFlexGap sx={{ minWidth: 0 }}>
    {children}
  </Stack>
);

/** A row that wraps. */
export const Row = ({ children, gap = 1 }: { children: ReactNode; gap?: number }) => (
  <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap }}>{children}</Box>
);

/** Title, subtitle and actions above a block. Nothing when there is none of them. */
export function Header({
  title,
  subtitle,
  actions,
  variant = "h6",
}: {
  title?: unknown;
  subtitle?: unknown;
  actions?: ReactNode;
  variant?: "h5" | "h6";
}) {
  const text = useText();
  if (!title && !subtitle && !actions) return null;
  return (
    <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1.5 }}>
      <Box sx={{ flex: "1 1 auto", minWidth: 0 }}>
        {title ? (
          <Typography variant={variant} component="h2">
            {String(title)}
          </Typography>
        ) : null}
        {subtitle ? (
          <Typography variant="body2" color="textSecondary">
            {text(subtitle)}
          </Typography>
        ) : null}
      </Box>
      {actions ? <Row>{actions}</Row> : null}
    </Box>
  );
}

/** A titled block is a card of its own; without a title it sits in the one around it. */
export function Panel({
  title,
  subtitle,
  actions,
  children,
}: {
  title?: unknown;
  subtitle?: unknown;
  actions?: ReactNode;
  children: ReactNode;
}) {
  if (!title) return <Box sx={{ minWidth: 0 }}>{children}</Box>;
  return (
    <Card variant="outlined" sx={{ minWidth: 0 }}>
      <CardContent sx={{ "&:last-child": { pb: 2 } }}>
        <Column>
          <Header title={title} subtitle={subtitle} actions={actions} />
          {children}
        </Column>
      </CardContent>
    </Card>
  );
}

export function Tag({ value, color }: { value: unknown; color?: unknown }) {
  const format = useFormat();
  const { nameOf } = useLanguage();
  if (value === null || value === undefined || value === "") return <>–</>;
  return (
    <Chip
      size="small"
      label={nameOf(String(value)) ?? format(value)}
      color={toColor(color) ?? statusColor(value) ?? "default"}
    />
  );
}

/** Only web, mail and phone links: a value from data must not run script. */
const href = (value: string) =>
  /^(https?:|mailto:|tel:)/i.test(value)
    ? value
    : /^[^\s@]+@[^\s@]+$/.test(value)
      ? `mailto:${value}`
      : /^www\./i.test(value)
        ? `https://${value}`
        : undefined;

/** One value of a record, shown as its type. */
export function Value({ value, type = "" }: { value: unknown; type?: string }) {
  const format = useFormat();
  const { words } = useLanguage();
  const kind = typeOf(type, value);
  if (value !== null && value !== undefined && value !== "") {
    if (kind === "tag") {
      return Array.isArray(value) ? (
        <Row gap={0.5}>
          {value.map((v, i) => (
            <Tag key={i} value={v} />
          ))}
        </Row>
      ) : (
        <Tag value={value} />
      );
    }
    if (kind === "bool") {
      const yes = value === true || value === "true";
      return (
        <NamedIcon
          name={yes ? "CheckCircle" : "Remove"}
          color={yes ? "success" : undefined}
          titleAccess={yes ? words.yes : words.no}
        />
      );
    }
    if (kind === "image") {
      return (
        <Box
          component="img"
          src={String(value)}
          alt=""
          sx={{ height: 36, maxWidth: 96, objectFit: "cover", borderRadius: 1, display: "block" }}
        />
      );
    }
    if (kind === "link" || kind === "email" || kind === "url" || kind === "tel") {
      const text = String(value);
      const to = href(kind === "tel" ? `tel:${text}` : text);
      if (to) {
        return (
          <Link href={to} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
            {text}
          </Link>
        );
      }
    }
  }
  return isNumeric(kind) ? (
    <Box component="span" sx={{ fontVariantNumeric: "tabular-nums" }}>
      {format(value, kind)}
    </Box>
  ) : (
    <>{format(value, kind)}</>
  );
}
