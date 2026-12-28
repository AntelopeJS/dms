import { z } from "zod";
import {
  isNull,
  isObject,
  isString,
  isUndefined,
} from "../../utils/internal/type-check";
import { ComponentBuilder } from "../../component";
import { ownEntry } from "../../internal/own-entry";
import type {
  adaptFieldValidationSchema,
  formEntries,
  FormSchemaSource,
  isAcceptanceField,
} from "../form-schema";
import {
  isFieldGroup,
  type FormBuilder,
  type FormField,
  type FormFieldOrGroup,
  type FormProps,
} from "../form-types";

/** @internal */
export function buildSchema(
  fields: FormFieldOrGroup[],
  adapt: typeof adaptFieldValidationSchema,
  isAcceptance: typeof isAcceptanceField,
) {
  const properties: Record<string, z.ZodTypeAny> = {};

  function addFieldToSchema(field: FormField): void {
    const baseSchema =
      field.required && isAcceptance(field)
        ? z.literal(true)
        : field.type.getValidation();
    properties[field.id] = adapt(baseSchema, {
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

const FIELDS_KEY = "fields";

function isFormBuilder(source: FormSchemaSource): source is FormBuilder {
  return source instanceof ComponentBuilder && FIELDS_KEY in source;
}

const SECTIONS_KEY = "sections";

function isFormProps(source: FormSchemaSource): source is FormProps {
  if (typeof source !== "object" || source === null) return false;
  return (
    (FIELDS_KEY in source && Array.isArray(source.fields)) ||
    (SECTIONS_KEY in source && Array.isArray(source.sections))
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
