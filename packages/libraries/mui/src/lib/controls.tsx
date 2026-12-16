"use client";

import Autocomplete from "@mui/material/Autocomplete";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormGroup from "@mui/material/FormGroup";
import FormHelperText from "@mui/material/FormHelperText";
import FormLabel from "@mui/material/FormLabel";
import InputAdornment from "@mui/material/InputAdornment";
import MenuItem from "@mui/material/MenuItem";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import Rating from "@mui/material/Rating";
import Slider from "@mui/material/Slider";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import {
  parseStructuredRules,
  useFormValidation,
  useIsStreaming,
  type ParsedRule,
} from "@openuidev/react-lang";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { isCurrency, isNumeric, type Option } from "./fields";
import { useLanguage, useOptions } from "./language";

// The inputs themselves, without knowing where their value lives: the form components bind them to
// a `$variable` or the form, RecordForm to a field of its record.

export interface ControlProps {
  name: string;
  label: string;
  value: unknown;
  onChange: (value: unknown) => void;
  error?: string | undefined;
  required?: boolean;
  disabled?: boolean;
}

/** Registers a field with the form around it. */
export function useRules(name: string, value: unknown, rules: Record<string, unknown>) {
  const validation = useFormValidation();
  const { message } = useLanguage();
  const isStreaming = useIsStreaming();
  const key = JSON.stringify(rules);
  const parsed = useMemo<ParsedRule[]>(() => parseStructuredRules(JSON.parse(key)), [key]);
  const live = useRef(value);
  live.current = value;
  const register = validation?.registerField;
  const unregister = validation?.unregisterField;
  useEffect(() => {
    if (isStreaming || !parsed.length || !register || !unregister) return undefined;
    register(name, parsed, () => live.current);
    return () => unregister(name);
  }, [name, parsed, isStreaming, register, unregister]);
  return {
    error: message(validation?.errors[name]),
    /** Clears an error once it is fixed. Shows no new one for what the user has not finished. */
    check: (next: unknown) => {
      if (validation?.errors[name]) validation.validateField(name, next, parsed);
    },
  };
}

export const TEXT_TYPES = [
  "text",
  "multiline",
  "number",
  "email",
  "password",
  "tel",
  "url",
  "date",
  "time",
  "datetime",
] as const;

/** The rule a type brings by itself. */
export const rulesOfType = (type: string): Record<string, unknown> =>
  type === "email" ? { email: true } : type === "url" ? { url: true } : {};

const toText = (value: unknown) => (value === null || value === undefined ? "" : String(value));

function toNumber(text: string): number | null {
  if (text.trim() === "") return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

/** The `type` attribute, and how much of an ISO date it takes. */
const DATE_INPUTS: Record<string, [type: string, length: number]> = {
  date: ["date", 10],
  datetime: ["datetime-local", 16],
  time: ["time", 5],
};

export function TextControl({
  name,
  label,
  value,
  onChange,
  error,
  required,
  disabled,
  type = "text",
  placeholder,
}: ControlProps & { type?: string; placeholder?: string | undefined }) {
  const numeric = isNumeric(type);
  const unit = isCurrency(type) ? type : type === "percent" ? "%" : undefined;
  const date = DATE_INPUTS[type];
  const multiline = type === "multiline";
  // Text like "1." or "-" is no number yet: keep it while it stands for the stored one
  const [typed, setTyped] = useState("");
  const stored = toText(value);
  const shown =
    numeric && typed !== "" && toNumber(typed) === (value ?? null)
      ? typed
      : date
        ? stored.slice(0, date[1])
        : stored;
  const native = TEXT_TYPES.find((t) => t === type) ?? "text";
  return (
    <TextField
      name={name}
      label={label}
      {...(multiline
        ? { multiline, minRows: 3 }
        : { type: numeric ? "number" : date ? date[0] : native })}
      value={shown}
      placeholder={placeholder ?? ""}
      error={!!error}
      helperText={error}
      required={required ?? false}
      disabled={disabled ?? false}
      fullWidth
      size="small"
      onChange={(e) => {
        const text = e.target.value;
        if (numeric) setTyped(text);
        onChange(numeric ? toNumber(text) : text);
      }}
      slotProps={{
        ...(date ? { inputLabel: { shrink: true } } : {}),
        ...(numeric ? { htmlInput: { step: "any" } } : {}),
        ...(unit
          ? { input: { endAdornment: <InputAdornment position="end">{unit}</InputAdornment> } }
          : {}),
      }}
    />
  );
}

/** Options compare by text: an id that is a number in the data can come back as a string. */
const same = (a: unknown, b: unknown) => toText(a) === toText(b);

/** The option's own value for the text an input returns. */
const valueOf = (items: Option[], text: string) => {
  const item = items.find((o) => same(o.value, text));
  return item ? item.value : text;
};

export function SelectControl({
  name,
  label,
  value,
  onChange,
  error,
  required,
  disabled,
  options,
}: ControlProps & { options: unknown }) {
  const items = useOptions(options);
  // The stored value stays visible while its options still load
  const isStray = toText(value) !== "" && !items.some((o) => same(o.value, value));
  return (
    <TextField
      select
      name={name}
      label={label}
      value={toText(value)}
      error={!!error}
      helperText={error}
      required={required ?? false}
      disabled={disabled ?? false}
      fullWidth
      size="small"
      sx={{ minWidth: 160 }}
      onChange={(e) => onChange(valueOf(items, e.target.value))}
    >
      {[...items, ...(isStray ? [{ value, label: toText(value) }] : [])].map((o, i) => (
        <MenuItem key={i} value={toText(o.value)}>
          {o.label}
        </MenuItem>
      ))}
    </TextField>
  );
}

export function AutocompleteControl({
  name,
  label,
  value,
  onChange,
  error,
  required,
  disabled,
  options,
  multiple = false,
  free = false,
}: ControlProps & { options: unknown; multiple?: boolean; free?: boolean }) {
  const items = useOptions(options);
  const find = (v: unknown): Option =>
    items.find((o) => same(o.value, v)) ?? { value: v, label: toText(v) };
  const read = (o: Option | string | null) => (o && typeof o === "object" ? o.value : o);
  const chosen: unknown[] = Array.isArray(value) ? value : [];
  return (
    <Autocomplete<Option, boolean, false, boolean>
      multiple={multiple}
      freeSolo={free}
      options={items}
      disabled={disabled ?? false}
      size="small"
      fullWidth
      value={multiple ? chosen.map(find) : toText(value) === "" ? null : find(value)}
      getOptionLabel={(o) => (typeof o === "string" ? o : o.label)}
      getOptionKey={(o) => (typeof o === "string" ? o : toText(o.value))}
      isOptionEqualToValue={(a, b) => same(read(a), read(b))}
      onChange={(_, next) =>
        onChange(
          Array.isArray(next)
            ? (next as (Option | string)[]).map(read)
            : read(next as Option | string | null),
        )
      }
      renderInput={(params) => (
        <TextField
          {...params}
          name={name}
          label={label}
          error={!!error}
          helperText={error}
          required={required ?? false}
        />
      )}
    />
  );
}

export function RadioControl({
  name,
  label,
  value,
  onChange,
  error,
  required,
  disabled,
  options,
}: ControlProps & { options: unknown }) {
  const id = useId();
  const items = useOptions(options);
  return (
    <FormControl error={!!error} required={required ?? false} disabled={disabled ?? false}>
      <FormLabel id={id}>{label}</FormLabel>
      <RadioGroup
        row={items.length <= 3}
        aria-labelledby={id}
        name={`${name}-${id}`}
        value={toText(value)}
        onChange={(_, next) => onChange(valueOf(items, next))}
      >
        {items.map((o, i) => (
          <FormControlLabel key={i} value={toText(o.value)} control={<Radio />} label={o.label} />
        ))}
      </RadioGroup>
      {error ? <FormHelperText>{error}</FormHelperText> : null}
    </FormControl>
  );
}

export function CheckboxesControl({
  label,
  value,
  onChange,
  error,
  required,
  disabled,
  options,
}: ControlProps & { options: unknown }) {
  const items = useOptions(options);
  const chosen: unknown[] = Array.isArray(value) ? value : [];
  return (
    <FormControl
      component="fieldset"
      error={!!error}
      required={required ?? false}
      disabled={disabled ?? false}
    >
      <FormLabel component="legend">{label}</FormLabel>
      <FormGroup>
        {items.map((o, i) => (
          <FormControlLabel
            key={i}
            label={o.label}
            control={
              <Checkbox
                checked={chosen.some((v) => same(v, o.value))}
                onChange={(_, on) =>
                  onChange(on ? [...chosen, o.value] : chosen.filter((v) => !same(v, o.value)))
                }
              />
            }
          />
        ))}
      </FormGroup>
      {error ? <FormHelperText>{error}</FormHelperText> : null}
    </FormControl>
  );
}

export function BooleanControl({
  name,
  label,
  value,
  onChange,
  error,
  required,
  disabled,
  kind,
}: ControlProps & { kind: "checkbox" | "switch" }) {
  const Input = kind === "switch" ? Switch : Checkbox;
  return (
    <FormControl error={!!error} disabled={disabled ?? false}>
      <FormControlLabel
        required={required ?? false}
        label={label}
        control={
          <Input
            name={name}
            checked={value === true || value === "true"}
            onChange={(_: unknown, on: boolean) => onChange(on)}
          />
        }
      />
      {error ? <FormHelperText>{error}</FormHelperText> : null}
    </FormControl>
  );
}

export function SliderControl({
  name,
  label,
  value,
  onChange,
  disabled,
  min,
  max,
  step,
}: ControlProps & { min: number; max: number; step: number }) {
  const id = useId();
  const n = toNumber(toText(value));
  // Dragging moves the thumb; the value, which can start a query, changes on release
  const [moving, setMoving] = useState<number | null>(null);
  return (
    <Box sx={{ px: 1 }}>
      <FormLabel id={id} sx={{ fontSize: "0.875rem" }}>
        {label}
      </FormLabel>
      <Slider
        name={name}
        aria-labelledby={id}
        min={min}
        max={max}
        step={step}
        disabled={disabled ?? false}
        valueLabelDisplay="auto"
        value={moving ?? n ?? min}
        onChange={(_, next) => setMoving(next as number)}
        onChangeCommitted={(_, next) => {
          setMoving(null);
          onChange(next);
        }}
      />
    </Box>
  );
}

export function RatingControl({
  name,
  label,
  value,
  onChange,
  error,
  disabled,
  readOnly = false,
}: ControlProps & { readOnly?: boolean }) {
  const id = useId();
  return (
    <FormControl component="fieldset" error={!!error}>
      {label ? (
        <FormLabel component="legend" sx={{ fontSize: "0.875rem" }}>
          {label}
        </FormLabel>
      ) : null}
      <Rating
        name={`${name}-${id}`}
        value={Number(value) || null}
        precision={readOnly ? 0.1 : 1}
        readOnly={readOnly}
        disabled={disabled ?? false}
        onChange={(_, next) => onChange(next)}
      />
      {error ? <FormHelperText>{error}</FormHelperText> : null}
    </FormControl>
  );
}

export function ToggleControl({
  value,
  onChange,
  disabled,
  options,
}: Pick<ControlProps, "value" | "onChange" | "disabled"> & { options: unknown }) {
  const items = useOptions(options);
  return (
    <ToggleButtonGroup
      exclusive
      size="small"
      color="primary"
      disabled={disabled ?? false}
      value={toText(value)}
      // A second click on the chosen one would leave none
      onChange={(_, next: string | null) => next !== null && onChange(valueOf(items, next))}
      sx={{ flexWrap: "wrap" }}
    >
      {items.map((o, i) => (
        <ToggleButton key={i} value={toText(o.value)} sx={{ px: 2, textTransform: "none" }}>
          {o.label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}

export interface StoredFile {
  name: string;
  type: string;
  size: number;
  dataUrl: string;
}

const readFile = (file: File) =>
  new Promise<StoredFile>((resolve, reject) => {
    const reader = new FileReader();
    const { name, type, size } = file;
    reader.onload = () => resolve({ name, type, size, dataUrl: String(reader.result) });
    reader.onerror = () => reject(reader.error ?? new Error("The file could not be read"));
    reader.readAsDataURL(file);
  });

export function FileControl({
  name,
  label,
  value,
  onChange,
  error,
  required,
  disabled,
  accept,
}: ControlProps & { accept?: string | undefined }) {
  const [problem, setProblem] = useState("");
  const file = value as StoredFile | null | undefined;
  const message = problem || error;
  return (
    <FormControl error={!!message}>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
        <Button component="label" variant="outlined" disabled={disabled ?? false}>
          {label}
          {required ? " *" : ""}
          <input
            type="file"
            hidden
            name={name}
            accept={accept}
            onChange={(e) => {
              const picked = e.target.files?.[0];
              e.target.value = "";
              if (!picked) return;
              setProblem("");
              readFile(picked).then(onChange, (err: Error) => setProblem(err.message));
            }}
          />
        </Button>
        {file?.name ? <Chip label={file.name} onDelete={() => onChange(null)} /> : null}
      </Box>
      {message ? <FormHelperText>{message}</FormHelperText> : null}
    </FormControl>
  );
}
