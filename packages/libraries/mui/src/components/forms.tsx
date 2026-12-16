"use client";

import Box from "@mui/material/Box";
import LinearProgress from "@mui/material/LinearProgress";
import {
  defineComponent,
  FormNameContext,
  FormValidationContext,
  useCreateFormValidation,
  useFormName,
  useGetFieldValue,
  useIsQueryLoading,
  useIsStreaming,
  useSetDefaultValue,
  useStateField,
} from "@openuidev/react-lang";
import { useEffect, useRef, type ReactNode } from "react";
import { z } from "zod/v4";
import {
  AutocompleteControl,
  BooleanControl,
  CheckboxesControl,
  FileControl,
  RadioControl,
  RatingControl,
  rulesOfType,
  SelectControl,
  SliderControl,
  TEXT_TYPES,
  TextControl,
  ToggleControl,
  useRules,
  type ControlProps,
} from "../lib/controls";
import { isRecord, parseLabel, type Row as DataRow, type FieldSpec } from "../lib/fields";
import { useFields, useLanguage } from "../lib/language";
import { bound, field, nodes, option, row, rules } from "../lib/schema";
import { Column, Panel, Row } from "../lib/ui";

/**
 * What a form component hands its control. The value lives in the `$variable` it is bound to, or
 * under the label's name in the form: then a plain value is what it starts with.
 */
function useControl(
  label: unknown,
  value: unknown,
  extra: Record<string, unknown> = {},
): ControlProps {
  const { text, required, name } = parseLabel(label);
  const formName = useFormName();
  const isStreaming = useIsStreaming();
  const getFieldValue = useGetFieldValue();
  const state = useStateField<unknown>(name, value);
  useSetDefaultValue({
    ...(formName === undefined ? {} : { formName }),
    name,
    existingValue: getFieldValue(formName, name),
    defaultValue: state.isReactive ? undefined : (value ?? undefined),
  });
  const { error, check } = useRules(name, state.value, {
    ...(required ? { required: true } : {}),
    ...extra,
  });
  return {
    name,
    label: text,
    value: state.value,
    onChange: (next) => {
      state.setValue(next);
      check(next);
    },
    error,
    required,
    disabled: isStreaming,
  };
}

const options = z.array(option);

export const TextField = defineComponent({
  name: "TextField",
  description: 'Any typed value: TextField("Email*", $email, "email").',
  props: z.object({
    label: z.string(),
    value: bound.any(),
    type: z.enum(TEXT_TYPES).optional(),
    rules: rules.optional(),
    placeholder: z.string().optional(),
  }),
  component: ({ props }) => {
    const type = TEXT_TYPES.find((t) => t === props.type) ?? "text";
    const control = useControl(props.label, props.value, { ...rulesOfType(type), ...props.rules });
    return <TextControl {...control} type={type} placeholder={props.placeholder} />;
  },
});

export const Select = defineComponent({
  name: "Select",
  description: "Choose one of a few.",
  props: z.object({ label: z.string(), options, value: bound.any() }),
  component: ({ props }) => (
    <SelectControl {...useControl(props.label, props.value)} options={props.options} />
  ),
});

export const Autocomplete = defineComponent({
  name: "Autocomplete",
  description:
    "Choose from many by typing. multiple: a list of them. free: also text that is no option, e.g. tags.",
  props: z.object({
    label: z.string(),
    options,
    value: bound.any(),
    multiple: z.boolean().optional(),
    free: z.boolean().optional(),
  }),
  component: ({ props }) => (
    <AutocompleteControl
      {...useControl(props.label, props.value)}
      options={props.options}
      multiple={props.multiple === true}
      free={props.free === true}
    />
  ),
});

export const RadioGroup = defineComponent({
  name: "RadioGroup",
  description: "Choose one, with all options visible.",
  props: z.object({ label: z.string(), options, value: bound.any() }),
  component: ({ props }) => (
    <RadioControl {...useControl(props.label, props.value)} options={props.options} />
  ),
});

export const CheckboxGroup = defineComponent({
  name: "CheckboxGroup",
  description: "Choose several. The value is a list.",
  props: z.object({ label: z.string(), options, value: bound.any() }),
  component: ({ props }) => (
    <CheckboxesControl {...useControl(props.label, props.value)} options={props.options} />
  ),
});

export const ToggleButtons = defineComponent({
  name: "ToggleButtons",
  description:
    'Switches a view or filter, always with one chosen: ToggleButtons(["all", "open"], $status).',
  props: z.object({ options, value: bound.any() }),
  component: ({ props }) => {
    const { value, onChange, disabled } = useControl("choice", props.value);
    return (
      <ToggleControl
        value={value}
        onChange={onChange}
        disabled={disabled ?? false}
        options={props.options}
      />
    );
  },
});

export const Checkbox = defineComponent({
  name: "Checkbox",
  description: "",
  props: z.object({ label: z.string(), value: bound.boolean() }),
  component: ({ props }) => (
    <BooleanControl {...useControl(props.label, props.value)} kind="checkbox" />
  ),
});

export const Switch = defineComponent({
  name: "Switch",
  description: "A setting that takes effect at once.",
  props: z.object({ label: z.string(), value: bound.boolean() }),
  component: ({ props }) => (
    <BooleanControl {...useControl(props.label, props.value)} kind="switch" />
  ),
});

export const Slider = defineComponent({
  name: "Slider",
  description: "0 to 100 by default.",
  props: z.object({
    label: z.string(),
    value: bound.number(),
    min: z.number().optional(),
    max: z.number().optional(),
    step: z.number().optional(),
  }),
  component: ({ props }) => (
    <SliderControl
      {...useControl(props.label, props.value)}
      min={props.min ?? 0}
      max={props.max ?? 100}
      step={props.step ?? 1}
    />
  ),
});

const EditableRating = ({ label, value }: { label: unknown; value: unknown }) => (
  <RatingControl {...useControl(label, value)} />
);

export const Rating = defineComponent({
  name: "Rating",
  description: "Stars from 1 to 5. readOnly: true only shows a value.",
  props: z.object({
    label: z.string(),
    value: bound.number(),
    readOnly: z.boolean().optional(),
  }),
  component: ({ props }) => {
    const shown = useStateField("rating", props.value);
    // A shown value is no form field: the ratings of a list would all share one
    return props.readOnly === true ? (
      <RatingControl
        name="rating"
        label={parseLabel(props.label).text}
        value={shown.isReactive ? shown.value : props.value}
        onChange={() => {}}
        readOnly
      />
    ) : (
      <EditableRating label={props.label} value={props.value} />
    );
  },
});

export const FileField = defineComponent({
  name: "FileField",
  description:
    'Picks a file. The value is {name, type, size, dataUrl}. accept: e.g. "image/*" or ".pdf".',
  props: z.object({ label: z.string(), value: bound.any(), accept: z.string().optional() }),
  component: ({ props }) => (
    <FileControl {...useControl(props.label, props.value)} accept={props.accept} />
  ),
});

/** The fields, their buttons below, and the validation they share. */
function FormFrame({
  name,
  title,
  buttons,
  children,
}: {
  name: string;
  title: string | undefined;
  buttons: ReactNode;
  children: ReactNode;
}) {
  const validation = useCreateFormValidation();
  return (
    <FormValidationContext.Provider value={validation}>
      <FormNameContext.Provider value={name}>
        <Panel title={title}>
          <Box role="form" aria-label={title || name}>
            <Column>
              {children}
              {buttons ? <Row>{buttons}</Row> : null}
            </Column>
          </Box>
        </Panel>
      </FormNameContext.Provider>
    </FormValidationContext.Provider>
  );
}

export const Form = defineComponent({
  name: "Form",
  description:
    "Fields and the buttons that send them. For when the fields need more than RecordForm can say. A title gives it its own card.",
  props: z.object({
    fields: nodes,
    buttons: nodes.optional(),
    title: z.string().optional(),
  }),
  component: ({ props, renderNode }) => (
    <FormFrame
      name={props.title ? parseLabel(props.title).name : "form"}
      title={props.title}
      buttons={props.buttons?.length ? renderNode(props.buttons) : null}
    >
      {renderNode(props.fields)}
    </FormFrame>
  ),
});

function RecordField({
  spec,
  value,
  onChange,
  disabled,
}: {
  spec: FieldSpec;
  value: unknown;
  onChange: (value: unknown) => void;
  disabled: boolean;
}) {
  const { error, check } = useRules(spec.key, value, {
    ...(spec.required ? { required: true } : {}),
    ...rulesOfType(spec.type),
  });
  const control: ControlProps = {
    name: spec.key,
    label: spec.label,
    value,
    onChange: (next) => {
      onChange(next);
      check(next);
    },
    error,
    required: spec.required,
    disabled,
  };
  if (spec.options) return <SelectControl {...control} options={spec.options} />;
  if (spec.type === "bool" || (!spec.type && typeof value === "boolean")) {
    return <BooleanControl {...control} kind="switch" />;
  }
  if (spec.type === "rating") return <RatingControl {...control} />;
  return (
    <TextControl {...control} type={spec.type || (typeof value === "number" ? "number" : "text")} />
  );
}

export const RecordForm = defineComponent({
  name: "RecordForm",
  description:
    'The form to create or edit one record. It writes all fields into one $variable, which the Mutation takes as its arguments: RecordForm($draft, ["name*", "email*:email", "role:admin|member", "active:bool"], [Button("Save", Action([@Run(save), @Back()]))]) with save = Mutation("save_user", $draft). To edit, pass the loaded record: it fills the form, and its id stays in $draft. To create, leave it out and end the action with @Reset($draft).',
  props: z.object({
    value: bound.any(),
    fields: z.array(field),
    buttons: nodes.optional(),
    record: row.optional(),
    title: z.string().optional(),
  }),
  component: ({ props, renderNode }) => {
    const fields = useFields(props.fields);
    const { words } = useLanguage();
    const state = useStateField<unknown>("record", props.value);
    const isStreaming = useIsStreaming();
    const isLoading = useIsQueryLoading();
    // The latest draft, also for a second change before the next render
    const draft = useRef<DataRow>({});
    draft.current = isRecord(state.value) ? state.value : {};
    const store = useRef(state.setValue);
    store.current = state.setValue;

    // A record that arrives, or another one, fills the form. The same one again does not: a
    // refetch must not undo what the user has typed.
    const loaded = isRecord(props.record) ? props.record : undefined;
    const signature = loaded && Object.keys(loaded).length ? JSON.stringify(loaded) : "";
    const filled = useRef("");
    useEffect(() => {
      if (isStreaming || !signature || filled.current === signature) return;
      filled.current = signature;
      store.current(JSON.parse(signature));
    }, [signature, isStreaming]);

    const waiting = isRecord(props.record) && !signature && isLoading;
    return (
      <FormFrame
        name="record"
        title={props.title}
        buttons={props.buttons?.length ? renderNode(props.buttons) : null}
      >
        {waiting ? <LinearProgress aria-label={words.loading} /> : null}
        <Box
          sx={{
            display: "grid",
            gap: 2,
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))",
          }}
        >
          {fields.map((spec) => (
            <Box
              key={spec.key}
              sx={{ minWidth: 0, ...(spec.type === "multiline" ? { gridColumn: "1 / -1" } : {}) }}
            >
              <RecordField
                spec={spec}
                value={draft.current[spec.key]}
                disabled={isStreaming || waiting}
                onChange={(next) => {
                  draft.current = { ...draft.current, [spec.key]: next };
                  store.current(draft.current);
                }}
              />
            </Box>
          ))}
        </Box>
      </FormFrame>
    );
  },
});
