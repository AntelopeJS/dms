import { z } from "zod";
import {
  isNull,
  isObject,
  isString,
  isUndefined,
} from "../../utils/internal/type-check";
import { ComponentBuilder } from "../../component";
import { ownEntry } from "../../internal/own-entry";
import { getDataTypeId } from "../data-types/core";
import type { formEntries, FormSchemaSource } from "../form-schema";
import {
  isFieldGroup,
  type FormBuilder,
  type FormField,
  type FormFieldOrGroup,
  type FormProps,
} from "../form-types";

/** Options of {@link adaptFieldValidationSchema}. */
export interface FieldValidationOptions {
  /**
   * The value is a map of values by locale, each empty (`""`) or checked by
   * the schema.
   */
  localized?: boolean;
  /** Without it the value may be `null` or absent. */
  required?: boolean;
  /**
   * The language a localized field falls back to: a value holding any
   * language must hold this one, reported on `[fallbackLocale]`. Read only
   * with `localized`.
   */
  fallbackLocale?: string;
}

const REQUIRED_MESSAGE = "$dms.field_errors.required";

function isFilledText(value: unknown): boolean {
  if (isString(value)) return value.trim() !== "";
  if (isUndefined(value)) return false;
  return isNull(value) ? false : true;
}

function isLocaleMap(value: unknown): value is Record<string, unknown> {
  return isObject(value) && !isNull(value);
}

/** @internal */
export function requiringLanguage(schema: z.ZodTypeAny): z.ZodTypeAny {
  return schema.refine(
    (value) => isLocaleMap(value) && Object.values(value).some(isFilledText),
    { message: REQUIRED_MESSAGE },
  );
}

/** @internal */
export function requiringValue(schema: z.ZodTypeAny): z.ZodTypeAny {
  const present =
    schema._zod.optout === "optional"
      ? schema.nonoptional({ message: REQUIRED_MESSAGE })
      : schema;
  return present.refine((value) => value !== "" && value !== null, {
    message: REQUIRED_MESSAGE,
  });
}

/** @internal */
export function withFallbackLocale(
  schema: z.ZodTypeAny,
  fallbackLocale: string,
): z.ZodTypeAny {
  return schema.superRefine((value, context) => {
    if (!isLocaleMap(value)) return;
    const isAnyFilled = Object.values(value).some(isFilledText);
    if (!isAnyFilled || isFilledText(ownEntry(value, fallbackLocale))) return;
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: REQUIRED_MESSAGE,
      path: [fallbackLocale],
    });
  });
}

/**
 * Adapts a Zod schema to handle localization and optional/required state. A
 * required text, file or list must also hold something, and a required
 * localized value must hold a language: an empty one is refused. The `Column`
 * decorator applies the localization rules to a data controller's fields, where
 * `@Mandatory` decides whether a value is required and accepts an empty text.
 */
export function adaptFieldValidationSchema(
  baseSchema: z.ZodTypeAny,
  options: FieldValidationOptions,
): z.ZodTypeAny {
  let schema = baseSchema;

  if (options.localized) {
    schema = z.record(z.string(), z.union([z.literal(""), schema]));
    if (options.fallbackLocale) {
      schema = withFallbackLocale(schema, options.fallbackLocale);
    }
  }

  if (!options.required) {
    schema = schema.nullable().optional();
  } else if (options.localized) {
    schema = requiringLanguage(schema);
  } else if (schema instanceof z.ZodString) {
    schema = schema.min(1);
  } else if (schema instanceof z.ZodArray) {
    schema = schema.min(1);
  } else {
    schema = requiringValue(schema);
  }

  return schema;
}

const BOOLEAN_TYPE_ID = "boolean";
const ACCEPTANCE_COMPONENTS = new Set(["dms-input-checkbox"]);

/** Whether a field is a box to tick: required, only `true` passes. */
export function isAcceptanceField(field: FormField): boolean {
  if (getDataTypeId(field.type) !== BOOLEAN_TYPE_ID) return false;
  const component = field.inputComponent ?? field.type.inputComponent();
  return ACCEPTANCE_COMPONENTS.has(component.componentName);
}

/**
 * The schema of the values a list of fields submits. It is one flat object: a
 * grouped field sits in it under its own `id`.
 */
export function buildFormSchema(
  fields: FormFieldOrGroup[],
): z.ZodObject<Record<string, z.ZodTypeAny>> {
  const properties: Record<string, z.ZodTypeAny> = {};

  function addFieldToSchema(field: FormField): void {
    const baseSchema =
      field.required && isAcceptanceField(field)
        ? z.literal(true)
        : field.type.getValidation();
    properties[field.id] = adaptFieldValidationSchema(baseSchema, {
      localized: field.localized,
      required: field.required,
      fallbackLocale: field.fallbackLocale,
    });
  }

  for (const item of fields) {
    if (isFieldGroup(item)) {
      for (const field of item.fields) {
        addFieldToSchema(field);
      }
    } else {
      addFieldToSchema(item);
    }
  }

  return z.object(properties);
}

function isFormBuilder(source: FormSchemaSource): source is FormBuilder {
  return source instanceof ComponentBuilder && "fields" in source;
}

function isFormProps(source: FormSchemaSource): source is FormProps {
  if (typeof source !== "object" || source === null) return false;
  return (
    ("fields" in source && Array.isArray(source.fields)) ||
    ("sections" in source && Array.isArray(source.sections))
  );
}

function sourceEntries(
  source: FormSchemaSource,
  entriesOf: typeof formEntries,
): FormFieldOrGroup[] {
  if (Array.isArray(source)) return source;
  if (isFormBuilder(source)) return source.fields;
  if (isFormProps(source)) return entriesOf(source);
  throw new Error("formSchema: unsupported source");
}

const COPY_ONLY_COMPONENT = "dms-copyable-text";

function isWritable(field: FormField): boolean {
  if (field.disabled || field.readonly) return false;
  const component = field.inputComponent ?? field.type.inputComponent();
  return component.componentName !== COPY_ONLY_COMPONENT;
}

/**
 * The fields of a form that a user can write, out of their groups: none
 * declared `readonly` or `disabled`, nor shown as a text to copy.
 *
 * @internal
 */
export function writableFields(
  source: FormSchemaSource,
  entriesOf: typeof formEntries,
): FormField[] {
  return sourceEntries(source, entriesOf)
    .flatMap((entry) => (isFieldGroup(entry) ? entry.fields : [entry]))
    .filter(isWritable);
}
