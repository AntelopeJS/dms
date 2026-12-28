import { z } from "zod";
import { adaptFieldValidationSchema, FormComponents } from "../form-schema";
import { DefaultDataCompareTypes } from "./compare-types";
import type { DefaultValue } from "../types";
import { DataType, getDataTypeId, RegisterDataType } from "./core";

/** A field of the rows an `ArrayType` holds, with a column header. */
export interface ArrayItemField {
  /** Gives the cells of the column their input and checks their value. */
  type: DataType;
  /** Header of its column (i18n key or literal); the key by default. */
  label?: string;
  /** A row is refused without it. */
  required?: boolean;
  /**
   * The value of this field in a row the user adds, and in the rows the
   * form opens with to reach `min`. A row is checked once edited or on
   * submit, not the moment it appears.
   */
  defaultValue?: DefaultValue;
}

/** A field of an `ArrayType`'s rows: its type alone, or with a header. */
export type ArrayItemFieldInput = DataType | ArrayItemField;

/** The options `ArrayType` takes. */
export type ArrayTypeOptions = {
  /** The fields of a row, by key: each row is an object of them. */
  of: Record<string, ArrayItemFieldInput>;
  /** Rows reordered by a drag handle. */
  sortable?: boolean;
  /**
   * Fewest rows; a shorter list is refused. The form creates the missing rows
   * as it opens, and rows cannot be removed below it.
   */
  min?: number;
  /** Most rows; a longer list is refused. The add button disappears there. */
  max?: number;
  /** Label of the "+ Add …" button (i18n key or literal). */
  addLabel?: string;
  /** Text a table cell or a card shows for no value, `-` by default. */
  fallback?: string;
};

/** The options `KeyValueType` takes. */
export type KeyValueTypeOptions = {
  /** Type of the values; a text by default. */
  valueType?: DataType;
  /**
   * Each pair has a box turning it on or off: the value of a key becomes
   * `{ value, enabled }`.
   */
  toggleable?: boolean;
  /** Label of the add button (i18n key or literal). "Add a row" without it. */
  addLabel?: string;
  /** Header of the key column (i18n key or literal). "Name" without it. */
  keyLabel?: string;
  /** Header of the value column (i18n key or literal). "Value" without it. */
  valueLabel?: string;
  /** Text a table cell or a card shows for no value, `-` by default. */
  fallback?: string;
};

/** The options `SecretType` takes. */
export type SecretTypeOptions = {
  /** "Show" reveals the value, in the browser only. Default `true`. */
  revealable?: boolean;
  /** A button copies the value. Default `true`. */
  copyable?: boolean;
  /**
   * POSTed after a confirmation, answering `{ value }`: "Rotate…" replaces
   * the secret with a new one, which the route stores itself, so the form
   * does not read it as a change to save. Takes the page URL tokens
   * (`{{params.X}}`, `{{query.X}}`), so an edit form names its record;
   * nothing is offered while one has no value.
   */
  rotateUrl?: string;
  /** i18n key with `$`, or a literal. */
  placeholder?: string;
  /** Text a table cell or a card shows for no value, `-` by default. */
  fallback?: string;
};

/** Languages a `CodeType` highlights. */
export const CODE_LANGUAGES = [
  "json",
  "sql",
  "html",
  "javascript",
  "text",
] as const;

/** A language a `CodeType` highlights: see `CODE_LANGUAGES`. */
export type CodeLanguage = (typeof CODE_LANGUAGES)[number];

/** The options `CodeType` takes. */
export type CodeTypeOptions = {
  /** `"json"` also refuses a text that does not parse. */
  language: CodeLanguage;
  /** A gutter numbering the lines. Default `true`. */
  lineNumbers?: boolean;
  /**
   * Height of the editor, in lines, before it grows with its text. Default 6.
   */
  minLines?: number;
  /** Lines shown before the editor scrolls. Default 20. */
  maxLines?: number;
  /**
   * GET, answering `{ items }` (or a list) of `{ label, detail?, icon? }`:
   * suggestions merged with `completions` and the language's keywords.
   * Takes the page URL tokens (`{{params.X}}`, `{{query.X}}`); nothing is
   * requested while one has no value.
   */
  completionsUrl?: string;
  /** Suggested beside the language's keywords and `completionsUrl`'s. */
  completions?: FormComponents.CodeCompletion[];
  /** i18n key with `$`, or a literal. */
  placeholder?: string;
  /** Text a table cell or a card shows for no value, `-` by default. */
  fallback?: string;
};

/** What the tags of a `TagsType` are. */
export const TAG_ITEM_TYPES = ["string", "email"] as const;

/** What the tags of a `TagsType` are: see `TAG_ITEM_TYPES`. */
export type TagItemType = (typeof TAG_ITEM_TYPES)[number];

/** The options `TagsType` takes. */
export type TagsTypeOptions = {
  /** `string` (default) or `email`: an address that is not one is refused. */
  itemType?: TagItemType;
  /**
   * Most tags. The form ignores the ones added past it, and a longer list is
   * refused.
   */
  max?: number;
  /** Offered as the user types. */
  suggestions?: string[];
  /** i18n key with `$`, or a literal. */
  placeholder?: string;
  /** Text a table cell or a card shows for no value, `-` by default. */
  fallback?: string;
};

const PRESENCE_COMPARE_MODES = [
  DefaultDataCompareTypes.IsEmpty,
  DefaultDataCompareTypes.IsNotEmpty,
];

const INVALID_JSON_MESSAGE = "$dms.field_errors.invalid_json";

function itemField(input: ArrayItemFieldInput): ArrayItemField {
  return input instanceof DataType ? { type: input } : input;
}

/**
 * A list of rows, each an object of the fields `of` declares, edited as a
 * repeater: a row per item, a column per field, rows added, removed and,
 * when `sortable`, reordered. The value is the list of objects.
 *
 * @docsApi
 */
@RegisterDataType("array")
export class ArrayType extends DataType {
  constructor(public readonly options: ArrayTypeOptions) {
    super(PRESENCE_COMPARE_MODES, undefined, { ...options });
  }

  private fields(): Array<[string, ArrayItemField]> {
    return Object.entries(this.options.of).map(([id, input]) => [
      id,
      itemField(input),
    ]);
  }

  protected defaultInputComponent() {
    return FormComponents.InputRepeater({
      columns: this.fields().map(([id, field]) => ({
        id,
        label: field.label ?? id,
        type: getDataTypeId(field.type),
        component: field.type.inputComponent(),
        required: field.required,
        defaultValue: field.defaultValue,
      })),
      sortable: this.options.sortable,
      min: this.options.min,
      max: this.options.max,
      addLabel: this.options.addLabel,
    });
  }

  getValidation() {
    const properties = Object.fromEntries(
      this.fields().map(([id, field]) => [
        id,
        adaptFieldValidationSchema(field.type.getValidation(), {
          required: field.required,
        }),
      ]),
    );
    let schema = z.array(z.object(properties));
    if (this.options.min !== undefined) schema = schema.min(this.options.min);
    if (this.options.max !== undefined) schema = schema.max(this.options.max);
    return schema;
  }
}

/**
 * Pairs of a name and a value (headers, labels, environment variables),
 * edited as a repeater of two columns. The value is an object, a key per
 * pair: its value, or `{ value, enabled }` when `toggleable`.
 *
 * @docsApi
 */
@RegisterDataType("key_value")
export class KeyValueType extends DataType {
  constructor(public readonly options: KeyValueTypeOptions = {}) {
    super(PRESENCE_COMPARE_MODES, undefined, { ...options });
  }

  private valueType(): DataType {
    return this.options.valueType ?? new DefaultTextType();
  }

  protected defaultInputComponent() {
    const valueType = this.valueType();
    return FormComponents.InputKeyValue({
      value: {
        type: getDataTypeId(valueType),
        component: valueType.inputComponent(),
      },
      toggleable: this.options.toggleable,
      addLabel: this.options.addLabel,
      keyLabel: this.options.keyLabel,
      valueLabel: this.options.valueLabel,
    });
  }

  getValidation() {
    const value = this.valueType().getValidation().nullable();
    const entry = this.options.toggleable
      ? z.object({ value, enabled: z.boolean() })
      : value;
    return z.record(z.string().min(1), entry);
  }
}

/**
 * A secret the module hands to the user (an API key, a webhook secret). It
 * travels as is: the input shows it masked but its last characters, "Show"
 * reveals it and the copy button copies it, in the browser; "Rotate…"
 * (with `rotateUrl`) asks the module for a new one.
 *
 * @docsApi
 */
@RegisterDataType("secret")
export class SecretType extends DataType {
  constructor(public readonly options: SecretTypeOptions = {}) {
    super(PRESENCE_COMPARE_MODES, undefined, { ...options });
  }

  protected defaultInputComponent() {
    return FormComponents.InputSecret({
      revealable: this.options.revealable ?? true,
      copyable: this.options.copyable ?? true,
      rotateUrl: this.options.rotateUrl,
      placeholder: this.options.placeholder,
    });
  }

  getValidation() {
    return z.string();
  }
}

function isJson(text: string): boolean {
  if (!text.trim()) return true;
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Code in a language (`json`, `sql`, `html`, `javascript` or `text`), stored
 * as text and edited in a code editor: line numbers, highlighting and an
 * autocomplete of the language's keywords and the module's `completions`.
 * JSON is refused when it does not parse.
 *
 * @docsApi
 */
@RegisterDataType("code")
export class CodeType extends DataType {
  constructor(public readonly options: CodeTypeOptions) {
    super(PRESENCE_COMPARE_MODES, undefined, { ...options });
  }

  protected defaultInputComponent() {
    const { fallback: _fallback, ...options } = this.options;
    return FormComponents.InputCode(options);
  }

  getValidation() {
    if (this.options.language !== "json") return z.string();
    return z.string().refine(isJson, { message: INVALID_JSON_MESSAGE });
  }
}

/**
 * A list of short texts typed as tags: a pill per item, duplicates ignored.
 * With `itemType: "email"`, an item that is no address is refused. A filter
 * keeps the rows holding a tag (`array_contains_string`, the text typed
 * matched inside each tag, case aside), or with none or some.
 *
 * @docsApi
 */
@RegisterDataType("tags")
export class TagsType extends DataType {
  constructor(public readonly options: TagsTypeOptions = {}) {
    super(
      [DefaultDataCompareTypes.ArrayContainsString, ...PRESENCE_COMPARE_MODES],
      DefaultDataCompareTypes.ArrayContainsString,
      { ...options },
    );
  }

  protected defaultInputComponent() {
    const { fallback: _fallback, ...options } = this.options;
    return FormComponents.InputTags(options);
  }

  override filterComponents() {
    return {
      default: FormComponents.InputText({
        placeholder: this.options.placeholder,
      }),
    };
  }

  getValidation() {
    const item =
      this.options.itemType === "email"
        ? z.string().email()
        : z.string().min(1);
    const list = z.array(item);
    return this.options.max === undefined ? list : list.max(this.options.max);
  }
}

/** The text a key-value pair holds when no value type is given. */
class DefaultTextType extends DataType {
  constructor() {
    super([]);
  }

  protected defaultInputComponent() {
    return FormComponents.InputText();
  }

  getValidation() {
    return z.string();
  }
}
