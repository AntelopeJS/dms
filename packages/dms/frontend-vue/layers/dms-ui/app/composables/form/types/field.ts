import type { FormFieldValue } from "./value";

/** A pill beside a read-only field's value. */
export interface FormFieldBadge {
  label: string;
  tone: string;
}

/** A link beside a read-only field's value: where it is changed. */
export interface FormFieldLink {
  label: string;
  to: string;
}

/** A pill or a link beside a read-only field's value. */
export interface FormFieldReadonly {
  badge?: FormFieldBadge;
  link?: FormFieldLink;
}

/** What a condition asks of the field it names (interface-dms `FieldConditionTests`). */
export interface FieldConditionTests {
  in: readonly unknown[];
  greater: number | Date | string;
  atLeast: number | Date | string;
  less: number | Date | string;
  atMost: number | Date | string;
  empty: true;
  filled: true;
}

/** One test on one field. */
export type FieldTest = {
  [Test in keyof FieldConditionTests]: { field: string } & Pick<
    FieldConditionTests,
    Test
  >;
}[keyof FieldConditionTests];

/** Holds on the values of the other fields: a test, or conditions combined. */
export type FieldCondition =
  | FieldTest
  | { all: readonly FieldCondition[] }
  | { any: readonly FieldCondition[] }
  | { not: FieldCondition };

export interface FormField {
  id: string;
  label?: string;
  description?: string;
  /** A grey help line under the control. */
  hint?: string;
  component: ComponentInfo;
  disabled?: boolean;
  /** Shown, not edited: `true`, or with a pill and a link. */
  readonly?: boolean | FormFieldReadonly;
  /** A create form shows it read-only and empty, rather than leaving it out. */
  showEmptyOnCreate?: boolean;
  required?: boolean;
  type?: string;
  defaultValue?: FormFieldValue;
  /** "Module default · Use default" while it holds something else. */
  offersDefault?: boolean;
  localized?: boolean;
  /** Shown only while the condition holds. Hidden, it is not required, but a value it holds is still sent. */
  visibleWhen?: FieldCondition;
  /** Read-only while the condition holds. A value it holds is still sent. */
  disabledWhen?: FieldCondition;
  /** A localized field's fallback language: filled whenever any language is. */
  fallbackLocale?: string;
}

export interface FieldGroup {
  id: string;
  label?: string;
  description?: string;
  fields: FormField[];
  orientation?: "horizontal" | "vertical";
  order?: number;
}

export type FormFieldOrGroup = FormField | FieldGroup;

/** How a sectioned form lists its sections. */
export type FormSectionNav = "side" | "jump" | "none";

/** A titled card of a form: the ids of the form's entries it holds. */
export interface FormSection {
  id: string;
  label: string;
  description?: string;
  icon?: string;
  /** Heading of the navigation (side list or chips) the section's entry sits under. */
  navGroup?: string;
  fieldIds: string[];
}

export function isFieldGroup(item: FormFieldOrGroup): item is FieldGroup {
  return "fields" in item && Array.isArray(item.fields);
}
