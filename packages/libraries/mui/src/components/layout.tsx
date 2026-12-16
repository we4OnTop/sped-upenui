"use client";

import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import MuiAccordion from "@mui/material/Accordion";
import AccordionDetails from "@mui/material/AccordionDetails";
import AccordionSummary from "@mui/material/AccordionSummary";
import Box from "@mui/material/Box";
import MuiButton from "@mui/material/Button";
import MuiCard from "@mui/material/Card";
import CardActions from "@mui/material/CardActions";
import CardContent from "@mui/material/CardContent";
import MuiDialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import MuiDivider from "@mui/material/Divider";
import MuiDrawer from "@mui/material/Drawer";
import MuiIconButton from "@mui/material/IconButton";
import MuiStack from "@mui/material/Stack";
import MuiStep from "@mui/material/Step";
import StepButton from "@mui/material/StepButton";
import MuiStepper from "@mui/material/Stepper";
import MuiTab from "@mui/material/Tab";
import MuiTabs from "@mui/material/Tabs";
import Typography from "@mui/material/Typography";
import {
  defineComponent,
  FormValidationContext,
  useCreateFormValidation,
  useFormValidation,
  useStateField,
  type ElementNode,
} from "@openuidev/react-lang";
import { useId, useState, type ReactNode } from "react";
import { z } from "zod/v4";
import { useLanguage } from "../lib/language";
import { bound, icon, nodes } from "../lib/schema";
import { Column, Header, iconOf, NamedIcon, Row } from "../lib/ui";

/** The elements of a list prop. An item can be missing while it streams, or by a condition. */
export const elements = (items: unknown): ElementNode[] =>
  (Array.isArray(items) ? items.flat() : []).filter(
    (item): item is ElementNode => !!item && typeof item === "object" && "props" in item,
  );

const FLEX = { start: "flex-start", center: "center", end: "flex-end", between: "space-between" };

export const Stack = defineComponent({
  name: "Stack",
  description: "Children below each other, or side by side in a row that wraps.",
  props: z.object({
    children: nodes,
    direction: z.enum(["column", "row"]).optional(),
    gap: z.number().optional(),
    justify: z.enum(["start", "center", "end", "between"]).optional(),
  }),
  component: ({ props, renderNode }) => {
    const isRow = props.direction === "row";
    return (
      <MuiStack
        direction={isRow ? "row" : "column"}
        spacing={typeof props.gap === "number" ? props.gap : 2}
        useFlexGap
        sx={{
          minWidth: 0,
          flexWrap: isRow ? "wrap" : "nowrap",
          alignItems: isRow ? "center" : "stretch",
          justifyContent: FLEX[props.justify ?? "start"] ?? "flex-start",
        }}
      >
        {renderNode(props.children)}
      </MuiStack>
    );
  },
});

export const Grid = defineComponent({
  name: "Grid",
  description:
    "Children side by side in equal columns, as many as fit. columns: a count, or the widths like [2, 1]. One column on a phone.",
  props: z.object({
    children: nodes,
    columns: z.union([z.number(), z.array(z.number())]).optional(),
  }),
  component: ({ props, renderNode }) => {
    const { columns } = props;
    const weights = Array.isArray(columns) ? columns.filter((n) => typeof n === "number") : [];
    const wide = weights.length
      ? weights.map((n) => `minmax(0, ${n}fr)`).join(" ")
      : typeof columns === "number" && columns >= 1
        ? `repeat(${Math.floor(columns)}, minmax(0, 1fr))`
        : undefined;
    return (
      <Box sx={{ containerType: "inline-size", minWidth: 0 }}>
        <Box
          sx={{
            display: "grid",
            gap: 2,
            alignItems: weights.length ? "start" : "stretch",
            gridTemplateColumns: wide
              ? "minmax(0, 1fr)"
              : "repeat(auto-fit, minmax(min(100%, 200px), 1fr))",
            ...(wide ? { "@container (min-width: 600px)": { gridTemplateColumns: wide } } : {}),
            "& > *": { minWidth: 0 },
          }}
        >
          {renderNode(props.children)}
        </Box>
      </Box>
    );
  },
});

export const Card = defineComponent({
  name: "Card",
  description: "A bordered block. actions: buttons at its bottom.",
  props: z.object({
    children: nodes,
    title: z.string().optional(),
    subtitle: z.string().optional(),
    actions: nodes.optional(),
  }),
  component: ({ props, renderNode }) => (
    <MuiCard variant="outlined" sx={{ minWidth: 0 }}>
      <CardContent sx={{ "&:last-child": { pb: 2 } }}>
        <Column>
          <Header title={props.title} subtitle={props.subtitle} />
          {renderNode(props.children)}
        </Column>
      </CardContent>
      {props.actions?.length ? (
        <CardActions sx={{ flexWrap: "wrap" }}>{renderNode(props.actions)}</CardActions>
      ) : null}
    </MuiCard>
  ),
});

export const Divider = defineComponent({
  name: "Divider",
  description: "A line, with an optional label.",
  props: z.object({ label: z.string().optional() }),
  component: ({ props }) => <MuiDivider>{props.label}</MuiDivider>,
});

export const Tab = defineComponent({
  name: "Tab",
  description: "",
  props: z.object({ label: z.string(), children: nodes, icon: icon.optional() }),
  component: () => null,
});

export const Tabs = defineComponent({
  name: "Tabs",
  description: "Views of one screen to switch between.",
  props: z.object({ items: z.array(Tab.ref) }),
  component: ({ props, renderNode }) => {
    const [open, setOpen] = useState(0);
    const id = useId();
    const items = elements(props.items);
    if (!items.length) return null;
    const active = Math.min(open, items.length - 1);
    return (
      <Box sx={{ minWidth: 0 }}>
        <MuiTabs
          value={active}
          onChange={(_, next: number) => setOpen(next)}
          variant="scrollable"
          sx={{ borderBottom: 1, borderColor: "divider", mb: 2 }}
        >
          {items.map((item, i) => (
            <MuiTab
              key={i}
              id={`${id}-tab-${i}`}
              aria-controls={`${id}-panel`}
              label={String(item.props["label"] ?? "")}
              icon={iconOf(item.props["icon"])}
              iconPosition="start"
              sx={{ minHeight: 48 }}
            />
          ))}
        </MuiTabs>
        <Box
          role="tabpanel"
          id={`${id}-panel`}
          aria-labelledby={`${id}-tab-${active}`}
          key={active}
        >
          <Column>{renderNode(items[active]?.props["children"])}</Column>
        </Box>
      </Box>
    );
  },
});

export const AccordionItem = defineComponent({
  name: "AccordionItem",
  description: "",
  props: z.object({ title: z.string(), children: nodes, open: z.boolean().optional() }),
  component: ({ props, renderNode }) => (
    <MuiAccordion
      variant="outlined"
      disableGutters
      defaultExpanded={props.open === true}
      slotProps={{ transition: { unmountOnExit: true } }}
    >
      <AccordionSummary expandIcon={<ExpandMoreIcon />}>
        <Typography sx={{ fontWeight: 500 }}>{props.title}</Typography>
      </AccordionSummary>
      <AccordionDetails>
        <Column>{renderNode(props.children)}</Column>
      </AccordionDetails>
    </MuiAccordion>
  ),
});

export const Accordion = defineComponent({
  name: "Accordion",
  description: "Sections that fold, e.g. a FAQ.",
  props: z.object({ items: z.array(AccordionItem.ref) }),
  component: ({ props, renderNode }) => <Box>{renderNode(props.items)}</Box>,
});

export const Step = defineComponent({
  name: "Step",
  description: "",
  props: z.object({ label: z.string(), children: nodes.optional() }),
  component: () => null,
});

/** Lets the buttons inside check the fields inside, as a Form does. */
function Checked({ children }: { children: ReactNode }) {
  const validation = useCreateFormValidation();
  return (
    <FormValidationContext.Provider value={validation}>{children}</FormValidationContext.Provider>
  );
}

export const Stepper = defineComponent({
  name: "Stepper",
  description:
    "A wizard: shows one Step at a time with Back and Next. Put the final button in the last Step. Steps without children only show progress; active counts from 0.",
  props: z.object({ steps: z.array(Step.ref), active: bound.number() }),
  component: ({ props, renderNode }) => {
    const wizard = (
      <Wizard steps={elements(props.steps)} active={props.active} render={renderNode} />
    );
    return useFormValidation() ? wizard : <Checked>{wizard}</Checked>;
  },
});

function Wizard({
  steps,
  active: current,
  render: renderNode,
}: {
  steps: ElementNode[];
  active: unknown;
  render: (value: unknown) => ReactNode;
}) {
  const [local, setLocal] = useState<number>();
  const validation = useFormValidation();
  const { words } = useLanguage();
  const field = useStateField<unknown>("active", current);
  if (!steps.length) return null;
  const wanted = Number((field.isReactive ? field.value : (local ?? field.value)) ?? 0) || 0;
  const active = Math.max(0, Math.min(wanted, steps.length));
  const isWizard = steps.some((step) => (step.props["children"] as unknown[])?.length > 0);
  const go = (next: number) => (field.isReactive ? field.setValue(next) : setLocal(next));
  const shown = Math.min(active, steps.length - 1);
  return (
    <Column gap={3}>
      <MuiStepper activeStep={active} nonLinear={isWizard} sx={{ flexWrap: "wrap", rowGap: 1 }}>
        {steps.map((step, i) => (
          <MuiStep key={i} completed={i < active}>
            <StepButton disabled={!isWizard || i > active} onClick={() => go(i)}>
              {String(step.props["label"] ?? "")}
            </StepButton>
          </MuiStep>
        ))}
      </MuiStepper>
      {isWizard ? (
        <>
          <Column key={shown}>{renderNode(steps[shown]?.props["children"])}</Column>
          <Row>
            {shown > 0 ? <MuiButton onClick={() => go(shown - 1)}>{words.back}</MuiButton> : null}
            {shown < steps.length - 1 ? (
              <MuiButton
                variant="outlined"
                // Only the fields of the open step are registered: exactly the ones to check
                onClick={() => (validation?.validateForm() ?? true) && go(shown + 1)}
              >
                {words.next}
              </MuiButton>
            ) : null}
          </Row>
        </>
      ) : null}
    </Column>
  );
}

const isOpen = (value: unknown) => value === true || value === "true";

export const Dialog = defineComponent({
  name: "Dialog",
  description:
    "A window above the page while open is true. Open it with @Set($open, true); it closes itself with X and Escape. A Form inside brings its own buttons.",
  props: z.object({
    title: z.string(),
    open: bound.boolean(),
    children: nodes,
    actions: nodes.optional(),
  }),
  component: ({ props, renderNode }) => {
    const { words } = useLanguage();
    const field = useStateField("open", props.open);
    const titleId = useId();
    const close = () => field.setValue(false);
    return (
      <MuiDialog
        open={isOpen(field.value)}
        onClose={close}
        fullWidth
        maxWidth="sm"
        aria-labelledby={titleId}
      >
        <Box sx={{ display: "flex", alignItems: "center", pr: 1.5 }}>
          <DialogTitle id={titleId} sx={{ flex: 1 }}>
            {props.title}
          </DialogTitle>
          <MuiIconButton aria-label={words.close} onClick={close}>
            <NamedIcon name="Close" />
          </MuiIconButton>
        </Box>
        <Checked>
          <DialogContent dividers>
            <Column>{renderNode(props.children)}</Column>
          </DialogContent>
          {props.actions?.length ? (
            <DialogActions>{renderNode(props.actions)}</DialogActions>
          ) : null}
        </Checked>
      </MuiDialog>
    );
  },
});

export const Drawer = defineComponent({
  name: "Drawer",
  description: "A panel that slides in from the right while open is true, e.g. details of a row.",
  props: z.object({ title: z.string(), open: bound.boolean(), children: nodes }),
  component: ({ props, renderNode }) => {
    const { words } = useLanguage();
    const field = useStateField("open", props.open);
    const close = () => field.setValue(false);
    return (
      <MuiDrawer
        anchor="right"
        open={isOpen(field.value)}
        onClose={close}
        slotProps={{ paper: { sx: { width: 440, maxWidth: "100%", p: 2 } } }}
      >
        <Column>
          <Header
            title={props.title}
            actions={
              <MuiIconButton aria-label={words.close} onClick={close}>
                <NamedIcon name="Close" />
              </MuiIconButton>
            }
          />
          {renderNode(props.children)}
        </Column>
      </MuiDrawer>
    );
  },
});
