"use client";

import AppBar from "@mui/material/AppBar";
import Badge from "@mui/material/Badge";
import Box from "@mui/material/Box";
import MuiBreadcrumbs from "@mui/material/Breadcrumbs";
import Drawer from "@mui/material/Drawer";
import IconButton from "@mui/material/IconButton";
import MuiList from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import {
  createTheme,
  darken,
  getContrastRatio,
  lighten,
  ThemeProvider,
  useTheme,
  type Theme,
} from "@mui/material/styles";
import Toolbar from "@mui/material/Toolbar";
import Typography from "@mui/material/Typography";
import { defineComponent, useCurrentScreen, useGetFieldValue } from "@openuidev/react-lang";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { z } from "zod/v4";
import { backAction, screenOf, useRunAction } from "../lib/actions";
import { createLanguage, LanguageContext, MUI_TEXTS, useLanguage, useText } from "../lib/language";
import { icon, node, nodes, optionalAction } from "../lib/schema";
import { Column, iconOf, NamedIcon, Row } from "../lib/ui";
import { elements } from "./layout";

interface Place {
  /** The screen whose menu entry is marked. */
  marked?: string | undefined;
  /** Whether the menu leads to the screen on show. */
  inMenu: boolean;
}
const PlaceContext = createContext<Place>({ inMenu: false });

export const NavItem = defineComponent({
  name: "NavItem",
  description: "A menu entry. It marks itself while its screen is open.",
  props: z.object({
    label: z.string(),
    action: optionalAction,
    icon: icon.optional(),
    badge: z.union([z.number(), z.string()]).optional(),
  }),
  component: ({ props }) => {
    const { run } = useRunAction();
    const { marked } = useContext(PlaceContext);
    const target = screenOf(props.action);
    const selected = target !== undefined && target === marked;
    const glyph = iconOf(props.icon);
    return (
      <ListItemButton
        selected={selected}
        aria-current={selected ? "page" : undefined}
        onClick={() => void run(props.label, props.action)}
        sx={{ borderRadius: 2, mb: 0.5 }}
      >
        {glyph ? <ListItemIcon sx={{ minWidth: 36 }}>{glyph}</ListItemIcon> : null}
        <ListItemText primary={props.label} />
        {props.badge ? <Badge badgeContent={props.badge} color="primary" sx={{ mr: 1 }} /> : null}
      </ListItemButton>
    );
  },
});

/** The color, moved away from the background until text in it can be read (4.5 to 1). */
function readable(color: string, { mode, background }: Theme["palette"]): string {
  const shift = mode === "dark" ? lighten : darken;
  let main = color;
  for (let i = 1; i <= 10 && getContrastRatio(main, background.paper) < 4.5; i++) {
    main = shift(color, i / 10);
  }
  return main;
}

/** The host's theme with another main color. A color that is none keeps the host's. */
function withPrimary(outer: Theme, main: unknown): Theme {
  if (typeof main !== "string" || !main) return outer;
  try {
    const primary = outer.palette.augmentColor({
      color: { main: readable(main, outer.palette) },
    });
    return createTheme(outer, { palette: { primary } });
  } catch {
    return outer;
  }
}

/** Remembers the last menu screen, so a detail screen keeps the entry it was opened from. */
function usePlace(nav: unknown): Place {
  const screen = useCurrentScreen();
  const [last, setLast] = useState<string>();
  const inMenu = elements(nav).some((item) => screenOf(item.props["action"]) === screen);
  if (screen && inMenu && screen !== last) setLast(screen);
  return { marked: inMenu ? screen : last, inMenu };
}

const WIDE = "@container (min-width: 900px)";

export const AppShell = defineComponent({
  name: "AppShell",
  description:
    'The frame of an application: top bar, menu and the current screen. color: the brand color as hex. language: the code of its language if that is not English, e.g. "de". labels: what keys and values of records are called, once for all screens: {customer: "Kunde", dueDate: "Fällig am", open: "offen"}.',
  props: z.object({
    title: z.string(),
    nav: z.array(NavItem.ref),
    content: node,
    actions: nodes.optional(),
    color: z.string().optional(),
    language: z.string().optional(),
    labels: z.record(z.string(), z.string()).optional(),
  }),
  component: ({ props, renderNode }) => {
    const [open, setOpen] = useState(false);
    const place = usePlace(props.nav);
    // The default theme when the host has none
    const outer = useTheme();
    const labels = JSON.stringify(props.labels ?? {});
    const language = useMemo(
      () => createLanguage(props.language, JSON.parse(labels)),
      [props.language, labels],
    );
    const theme = useMemo(() => {
      const colored = withPrimary(outer, props.color);
      const texts = MUI_TEXTS[language.code];
      return texts ? createTheme(colored, ...texts) : colored;
    }, [outer, props.color, language.code]);
    const hasNav = elements(props.nav).length > 0;
    const menu: ReactNode = (
      <MuiList component="div" sx={{ p: 1.5 }} onClick={() => setOpen(false)}>
        {renderNode(props.nav)}
      </MuiList>
    );
    return (
      <ThemeProvider theme={theme}>
        <LanguageContext.Provider value={language}>
          <PlaceContext.Provider value={place}>
            <Box
              sx={{
                containerType: "inline-size",
                minHeight: "100dvh",
                bgcolor: "background.default",
                color: "text.primary",
              }}
            >
              <AppBar position="sticky" elevation={0}>
                <Toolbar sx={{ gap: 1 }}>
                  {hasNav ? (
                    <IconButton
                      color="inherit"
                      edge="start"
                      aria-label={language.words.menu}
                      onClick={() => setOpen(true)}
                      sx={{ [WIDE]: { display: "none" } }}
                    >
                      <NamedIcon name="Menu" />
                    </IconButton>
                  ) : null}
                  <Typography variant="h6" component="h1" noWrap sx={{ flex: 1 }}>
                    {props.title}
                  </Typography>
                  {props.actions?.length ? <Row>{renderNode(props.actions)}</Row> : null}
                </Toolbar>
              </AppBar>
              <Box sx={{ display: "flex" }}>
                {hasNav ? (
                  <>
                    <Box
                      component="nav"
                      aria-label="Main"
                      sx={{
                        display: "none",
                        width: 240,
                        flexShrink: 0,
                        borderRight: 1,
                        borderColor: "divider",
                        minHeight: "calc(100dvh - 64px)",
                        [WIDE]: { display: "block" },
                      }}
                    >
                      <Box sx={{ position: "sticky", top: 64 }}>{menu}</Box>
                    </Box>
                    <Drawer
                      open={open}
                      onClose={() => setOpen(false)}
                      slotProps={{ paper: { component: "nav", sx: { width: 260 } } }}
                    >
                      {menu}
                    </Drawer>
                  </>
                ) : null}
                <Box
                  component="main"
                  sx={{ flex: 1, minWidth: 0, p: 2, [WIDE]: { p: 3 }, maxWidth: 1400, mx: "auto" }}
                >
                  {renderNode(props.content)}
                </Box>
              </Box>
            </Box>
          </PlaceContext.Provider>
        </LanguageContext.Provider>
      </ThemeProvider>
    );
  },
});

export const Page = defineComponent({
  name: "Page",
  description:
    "A screen: its title, the main actions on the right and the content below. A screen the menu does not lead to gets an arrow back by itself.",
  props: z.object({
    title: z.string(),
    children: nodes,
    actions: nodes.optional(),
    subtitle: z.string().optional(),
  }),
  component: ({ props, renderNode }) => {
    const { run } = useRunAction();
    const { inMenu } = useContext(PlaceContext);
    const { words } = useLanguage();
    const text = useText();
    // `$back` is the history @Go keeps: without one there is nowhere to return to
    const canGoBack = !!useGetFieldValue()(undefined, "$back") && !inMenu;
    return (
      <Column gap={2.5}>
        <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1.5 }}>
          {canGoBack ? (
            <IconButton
              aria-label={words.back}
              edge="start"
              onClick={() => void run("Back", backAction)}
            >
              <NamedIcon name="ArrowBack" />
            </IconButton>
          ) : null}
          <Box sx={{ flex: "1 1 auto", minWidth: 0 }}>
            <Typography variant="h5" component="h2">
              {props.title}
            </Typography>
            {props.subtitle ? (
              <Typography variant="body2" color="textSecondary">
                {text(props.subtitle)}
              </Typography>
            ) : null}
          </Box>
          {props.actions?.length ? <Row>{renderNode(props.actions)}</Row> : null}
        </Box>
        {renderNode(props.children)}
      </Column>
    );
  },
});

export const Breadcrumbs = defineComponent({
  name: "Breadcrumbs",
  description: "The path to this screen: Links, then the name of this one.",
  props: z.object({ items: nodes }),
  component: ({ props, renderNode }) => (
    <MuiBreadcrumbs>
      {(props.items ?? []).map((item, i) => (
        <Box key={i}>{renderNode(item)}</Box>
      ))}
    </MuiBreadcrumbs>
  ),
});
