import type { ComponentInfoSerialized } from "../component";
import type { Tone } from "../tones";
import type { DataType } from "./data-type";

/**
 * Valid default values for form fields and columns. An object is a row of
 * an `ArrayType` field, a value per key: a list field defaults to its rows.
 */
export type DefaultValue =
  | string
  | number
  | boolean
  | Date
  | null
  | DefaultValue[]
  | { [key: string]: DefaultValue };

/** A pill shown beside a read-only field's value. */
export interface FormFieldBadge {
  /** i18n key or literal. */
  label: string;
  tone: Tone;
}

/** A link shown beside a read-only field's value: where it is changed. */
export interface FormFieldLink {
  /** i18n key or literal. */
  label: string;
  /** Takes the page URL tokens (`{{params.X}}`, `{{query.X}}`). */
  to: string;
}

/** A field shown, not edited, with what tells why or where to change it. */
export interface FormFieldReadonly {
  badge?: FormFieldBadge;
  link?: FormFieldLink;
}

/**
 * The fixed value a comparison reads a field against. A number compares with
 * a number: an amount of money is written in the unit its field stores. A
 * date is a `Date` or ISO 8601 text and compares with a date: a day without a
 * time (`"2026-06-01"`) compares whole days.
 */
export type FieldConditionBound = number | Date | string;

/** What a {@link FieldTest} can ask of the field it names. */
export interface FieldConditionTests {
  /**
   * The field holds one of these values, compared as is (a select's or
   * status's value, a boolean; `null` for a field without a value).
   */
  in: readonly unknown[];
  /** The field is above the bound, or after it. */
  greater: FieldConditionBound;
  /** The field is the bound, above it or after it. */
  atLeast: FieldConditionBound;
  /** The field is below the bound, or before it. */
  less: FieldConditionBound;
  /** The field is the bound, below it or before it. */
  atMost: FieldConditionBound;
  /**
   * The field is empty: it holds no value, blank text, or a list or an object
   * whose every part is empty. `false` and `0` are values.
   */
  empty: true;
  /** The field is not empty. */
  filled: true;
}

/**
 * One test on one field: `{ field: "stage", in: ["lost"] }`,
 * `{ field: "amount", atLeast: 100000 }`, `{ field: "owner", empty: true }`.
 * A comparison (`greater`, `atLeast`, `less`, `atMost`) is false while the
 * field is empty.
 */
export type FieldTest = {
  [Test in keyof FieldConditionTests]: { field: string } & Pick<
    FieldConditionTests,
    Test
  >;
}[keyof FieldConditionTests];

/**
 * Holds on the values of the other fields of the same form: a
 * {@link FieldTest}, or conditions combined at any depth with `all` (each one
 * holds), `any` (one of them holds) and `not` (it does not hold).
 */
export type FieldCondition =
  | FieldTest
  | { all: readonly FieldCondition[] }
  | { any: readonly FieldCondition[] }
  | { not: FieldCondition };

export interface FormField {
  id: string;
  label?: string;
  description?: string;
  /** A grey help line under the control (i18n key or literal). */
  hint?: string;
  type: DataType;
  inputComponent?: ComponentInfoSerialized;
  disabled?: boolean;
  /**
   * The value is shown, not edited: `true`, or with a pill (`badge`) and a
   * link to where it is changed (`link`).
   */
  readonly?: boolean | FormFieldReadonly;
  /**
   * A form creating a record leaves out a read-only field (`disabled` or
   * `readonly`) that holds nothing yet, a value the server sets once the
   * record exists: `true` shows it empty all the same.
   */
  showEmptyOnCreate?: boolean;
  required?: boolean;
  /** The value of a new record: the field starts with it. */
  defaultValue?: DefaultValue;
  /**
   * `defaultValue` is the module's default for a setting, not only a new
   * record's starting value: while the field holds something else, it shows
   * "Module default: X" with "Use default", which puts it back. Off unless
   * set, so a record form (a table view's) never presents a column's initial
   * value as a default the user strayed from.
   */
  offersDefault?: boolean;
  localized?: boolean;
  /**
   * The language a localized field falls back to (its `@Localized`
   * `fallbackLocale`): a value in any language requires one in this one.
   */
  fallbackLocale?: string;
  /**
   * Shown only while the condition holds, from the moment the form opens:
   * hidden, the field is neither required nor sent. A table view's data
   * routes hold to it as well (see `ColumnOptions.visibleWhen`).
   */
  visibleWhen?: FieldCondition;
  /**
   * Shown read-only while the condition holds, from the moment the form
   * opens: its value is not sent. A table view's data routes hold to it as
   * well (see `ColumnOptions.disabledWhen`).
   */
  disabledWhen?: FieldCondition;
}

export interface FormFieldSerialized extends Omit<
  FormField,
  "type" | "inputComponent"
> {
  component: ComponentInfoSerialized;
  type: string;
}
