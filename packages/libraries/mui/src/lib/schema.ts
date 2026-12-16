import { action, reactive, tagSchemaId } from "@openuidev/react-lang";
import { z } from "zod/v4";

// Prop types many components share. Each prints as one word in the prompt.

/** Any component, text or number. Not a union of every component: that would fill the prompt. */
export const node = z.any();
tagSchemaId(node, "Node");
export const nodes = z.array(node);

export const color = z.string();
tagSchemaId(color, "Color");

export const icon = z.string();
tagSchemaId(icon, "Icon");

/** A column, form field, record detail or chart series: see lib/fields. */
export const field = z.string();
tagSchemaId(field, "Field");

/** A choice: text, {value, label}, or a row with an id and a name. */
export const option = z.any();
tagSchemaId(option, "Option");

export const row = z.any();
tagSchemaId(row, "Row");
export const rows = z.array(row);

export const rules = z.object({
  min: z.number().optional(),
  max: z.number().optional(),
  minLength: z.number().optional(),
  maxLength: z.number().optional(),
  pattern: z.string().optional(),
});
tagSchemaId(rules, "Rules");

export const optionalAction = action().optional();

/** The `$variable` a component writes, or the value it starts with. */
export const bound = {
  any: () => reactive(z.any().optional()),
  boolean: () => reactive(z.boolean().optional()),
  number: () => reactive(z.number().optional()),
  string: () => reactive(z.string().optional()),
};
