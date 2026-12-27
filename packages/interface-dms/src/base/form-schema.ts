import type { ComponentInfoSerialized } from "../component";
import "../component";
import "../uploads";
import { z } from "zod";
import { getDataTypeId } from "./data-types/core";
import type * as ComponentOptions from "./form-component-options";
import type * as RelationPickers from "./form-relation-options";
import "./internal/form-block-schema";
import {
  FormBuilder,
  FormField,
  FormFieldOrGroup,
  FormFieldOrGroupSerialized,
  FormFunctions,
  FormProps,
  type SetFieldValueParams,
} from "./form-types";
import {
  createForm,
  formComponent,
  serializeFormEntry,
} from "./internal/form-schema-components";
import {
  buildSchema,
  isFormBuilder,
  isFormProps,
  requiringLanguage,
  requiringValue,
  withFallbackLocale,
} from "./internal/form-schema-validation";

export * from "./form-block-schema";

/** Options of {@link adaptFieldValidationSchema}. */
export interface FieldValidationOptions {
  /**
   * The value is a map of values by locale, each checked by the schema. A
   * language left empty (`""`) passes, as the form writes it.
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
  return buildSchema(fields, adaptFieldValidationSchema, isAcceptanceField);
}

/** Every entry of a form: its own fields and groups, then each section's. */
export function formEntries(
  options: Pick<FormProps, "fields" | "sections">,
): FormFieldOrGroup[] {
  return [
    ...(options.fields ?? []),
    ...(options.sections ?? []).flatMap((section) => section.fields),
  ];
}

/** What {@link formSchema} reads the fields of a form from. */
export type FormSchemaSource = FormFieldOrGroup[] | FormProps | FormBuilder;

/**
 * The schema a form validates its values with, for the route that receives
 * them to check the same rules. It covers the fields of the `sections` too.
 *
 * Call `safeParseAsync`: a type can check its value asynchronously, and
 * `safeParse` then throws. The schema ignores `visibleWhen`, `disabledWhen`
 * and the watches, so a required field stays required while it is hidden.
 *
 * @throws When `source` is neither a list, a form nor options holding `fields`
 * or `sections`.
 */
export function formSchema(
  source: FormSchemaSource,
): z.ZodObject<Record<string, z.ZodTypeAny>> {
  if (Array.isArray(source)) return buildFormSchema(source);
  if (isFormBuilder(source)) return buildFormSchema(source.fields);
  if (isFormProps(source)) return buildFormSchema(formEntries(source));
  throw new Error("formSchema: unsupported source");
}

/**
 * The entries as the frontend receives them: each field's data type becomes
 * its registered id (`"unknown"` for an unregistered class) and its input is
 * settled, `inputComponent` or else the one of the type.
 */
export function serializeFormFields(
  fields: FormFieldOrGroup[],
): FormFieldOrGroupSerialized[] {
  return fields.map(serializeFormEntry);
}

/**
 * `options` is optional because a page is written as it is built: the editor
 * places a block before anything is configured, and writes that as the bare
 * call `Form()`. A page under construction has to compile — it is typechecked
 * on every edit — so a block with nothing set yet has to be a legal call.
 *
 * @docsApi
 */
export const Form = (options?: FormProps): FormBuilder => {
  const fields = options ? formEntries(options) : [];
  const schema = buildFormSchema(fields);
  const serializedFields = serializeFormFields(fields);

  return createForm(options, fields, schema, serializedFields);
};

/**
 * The inputs a form field can show, one function each. A data type calls them
 * for its default input. Set one as `inputComponent` of a field or a column to
 * show another. Every `placeholder`, `label` and `description` among their
 * options is an i18n key with `$`, or a literal.
 */
export namespace FormComponents {
  /** See `InputWidth` of `base/form-component-options`. */
  export type InputWidth = ComponentOptions.InputWidth;
  export interface RichTextOptions extends ComponentOptions.RichTextOptions {}
  /** One option of a select, whatever display shows it. */
  export interface SelectOption extends ComponentOptions.SelectOption {}
  /** The text a boolean control shows beside it, or a card's title and body. */
  export interface BooleanControlOptions
    extends ComponentOptions.BooleanControlOptions {}
  /** Options of {@link InputBooleanCard}. */
  export interface BooleanCardOptions
    extends ComponentOptions.BooleanCardOptions {}
  /** Options of {@link InputChoiceCards}. */
  export interface ChoiceCardsOptions
    extends ComponentOptions.ChoiceCardsOptions {}
  /** Options of {@link InputSegmentedSelect}, which picks a single option. */
  export interface SegmentedSelectOptions
    extends ComponentOptions.SegmentedSelectOptions {}
  /** A field of the rows a repeater edits: one column. */
  export interface RepeaterColumn extends ComponentOptions.RepeaterColumn {}
  /** Options of {@link InputRepeater}. */
  export interface RepeaterOptions extends ComponentOptions.RepeaterOptions {}
  /** The value column of a key-value editor. */
  export interface KeyValueColumn extends ComponentOptions.KeyValueColumn {}
  /** Options of {@link InputKeyValue}. */
  export interface KeyValueOptions extends ComponentOptions.KeyValueOptions {}
  /** Options of {@link InputSecret}. */
  export interface SecretOptions extends ComponentOptions.SecretOptions {}
  /** Options of {@link InputCopyableText}. */
  export interface CopyableTextOptions
    extends ComponentOptions.CopyableTextOptions {}
  /** A suggestion of a code editor's autocomplete. */
  export interface CodeCompletion extends ComponentOptions.CodeCompletion {}
  /** Options of {@link InputCode}. */
  export interface CodeOptions extends ComponentOptions.CodeOptions {}
  /** Options of {@link InputTags}. */
  export interface TagsOptions extends ComponentOptions.TagsOptions {}
  export interface InputEmailOptions
    extends ComponentOptions.InputEmailOptions {}
  export interface InputColorOptions
    extends ComponentOptions.InputColorOptions {}
  export interface InputPasswordOptions
    extends ComponentOptions.InputPasswordOptions {}
  /** See `InputNumberOptions` of `base/form-component-options`. */
  export interface InputNumberOptions
    extends ComponentOptions.InputNumberOptions {}
  export interface InputTimeOptions extends ComponentOptions.InputTimeOptions {}
  export interface InputPhoneOptions
    extends ComponentOptions.InputPhoneOptions {}
  /** A legal or bank identifier `InputIdentifier` reads. */
  export type IdentifierKind = ComponentOptions.IdentifierKind;
  /** See `InputIdentifierOptions` of `base/form-component-options`. */
  export type InputIdentifierOptions = ComponentOptions.InputIdentifierOptions;
  export interface InputTextOptions extends ComponentOptions.InputTextOptions {}
  /** Options of {@link InputRadioGroup}. */
  export interface RadioGroupOptions
    extends ComponentOptions.RadioGroupOptions {}
  /** Options of {@link InputSelect}. */
  export interface SelectOptions extends ComponentOptions.SelectOptions {}

  /** See `RelationFilterBy` of `base/form-relation-options`. */
  export interface RelationFilterBy extends RelationPickers.RelationFilterBy {}
  /** Options of {@link InputRelation}. */
  export interface RelationOptions extends RelationPickers.RelationOptions {}
  /** Which field of a row fills each part of an {@link InputCascader}. */
  export interface CascaderRelationKeyMapping
    extends RelationPickers.CascaderRelationKeyMapping {}
  /** Options of {@link InputCascader}. */
  export interface CascaderRelationOptions
    extends RelationPickers.CascaderRelationOptions {}
  /** Options of {@link InputSlider}. */
  export interface SliderOptions extends ComponentOptions.SliderOptions {}
  /** Options of {@link InputTextarea}. */
  export interface TextareaOptions extends ComponentOptions.TextareaOptions {}
  /** Options of {@link Calendar} and {@link DatePicker}. */
  export interface CalendarOptions extends ComponentOptions.CalendarOptions {}
  export interface DatePickerRangeOptions
    extends ComponentOptions.DatePickerRangeOptions {}
  /** Options of {@link InputAddress}. */
  export interface AddressOptions extends ComponentOptions.AddressOptions {}
  export interface FileOptions extends ComponentOptions.FileOptions {}
  /** See `ImageResizeOptions` of `base/form-component-options`. */
  export interface ImageResizeOptions
    extends ComponentOptions.ImageResizeOptions {}
  /** See `ImageOptions` of `base/form-component-options`. */
  export interface ImageOptions extends ComponentOptions.ImageOptions {}

  /**
   * A box to tick. A required boolean field that shows it must be ticked: only
   * `true` passes.
   */
  export function InputCheckbox(
    options?: BooleanControlOptions,
  ): ComponentInfoSerialized<BooleanControlOptions> {
    return formComponent("dms-input-checkbox", options);
  }

  /** A boolean as a bordered card: an icon, a title and a switch. */
  export function InputBooleanCard(
    options?: BooleanCardOptions,
  ): ComponentInfoSerialized<BooleanCardOptions> {
    return formComponent("dms-boolean-card", options);
  }

  /** The options of a select as cards, one picked or several. */
  export function InputChoiceCards(
    options: ChoiceCardsOptions,
  ): ComponentInfoSerialized<ChoiceCardsOptions> {
    return formComponent("dms-choice-cards", options);
  }

  /** The options of a select as segments of one control. */
  export function InputSegmentedSelect(
    options: SegmentedSelectOptions,
  ): ComponentInfoSerialized<SegmentedSelectOptions> {
    return formComponent("dms-segmented-select", options);
  }

  /** Rows of fields, added, removed and reordered (`ArrayType`). */
  export function InputRepeater(
    options: RepeaterOptions,
  ): ComponentInfoSerialized<RepeaterOptions> {
    return formComponent("dms-input-repeater", options);
  }

  /** Pairs of a name and a value (`KeyValueType`). */
  export function InputKeyValue(
    options: KeyValueOptions,
  ): ComponentInfoSerialized<KeyValueOptions> {
    return formComponent("dms-key-value", options);
  }

  /** A secret, masked until shown (`SecretType`). */
  export function InputSecret(
    options?: SecretOptions,
  ): ComponentInfoSerialized<SecretOptions> {
    return formComponent("dms-input-secret", options);
  }

  /** A read-only value with a copy button (`StringType({ copyable })`). */
  export function InputCopyableText(
    options?: CopyableTextOptions,
  ): ComponentInfoSerialized<CopyableTextOptions> {
    return formComponent("dms-copyable-text", options);
  }

  /** A code editor (`CodeType`). */
  export function InputCode(
    options: CodeOptions,
  ): ComponentInfoSerialized<CodeOptions> {
    return formComponent("dms-input-code", options);
  }

  /** A list of short texts typed as tags (`TagsType`). */
  export function InputTags(
    options?: TagsOptions,
  ): ComponentInfoSerialized<TagsOptions> {
    return formComponent("dms-input-tags", options);
  }

  /**
   * A text field for an e-mail address. `EmailType` checks the address, not the
   * input.
   */
  export function InputEmail(
    options?: InputEmailOptions,
  ): ComponentInfoSerialized<InputEmailOptions> {
    return formComponent("dms-input-email", options);
  }

  /** A text field for a hex colour (`#1f6feb`), with a colour picker. */
  export function InputColor(
    options?: InputColorOptions,
  ): ComponentInfoSerialized<InputColorOptions> {
    return formComponent("dms-input-color", options);
  }

  /** A masked text field, with a button showing the characters typed. */
  export function InputPassword(
    options?: InputPasswordOptions,
  ): ComponentInfoSerialized<InputPasswordOptions> {
    return formComponent("dms-input-password", options);
  }

  /** A number field with stepper buttons (`NumberType`, `PriceType`). */
  export function InputNumber(
    options?: InputNumberOptions,
  ): ComponentInfoSerialized<InputNumberOptions> {
    return formComponent("dms-input-number", options);
  }
  /** A percentage whose value is a fraction: 25 typed is stored as `0.25`. */
  export function InputPercentage(
    options?: InputNumberOptions,
  ): ComponentInfoSerialized<InputNumberOptions> {
    return formComponent("dms-input-percentage", options);
  }

  /**
   * A duration typed as text ("1:30", "1h30", "90 min"), held in milliseconds.
   * A text it cannot read empties the value and shows an error.
   */
  export function InputTime(
    options?: InputTimeOptions,
  ): ComponentInfoSerialized<InputTimeOptions> {
    return formComponent("dms-input-time", options);
  }

  /** A text field of one line. {@link InputTextarea} takes several. */
  export function InputText(
    options?: InputTextOptions,
  ): ComponentInfoSerialized<InputTextOptions> {
    return formComponent("dms-input-text", options);
  }

  /**
   * A phone number behind a country selector. The value is in E.164
   * ("+32494669443") once the text reads as a number, and the text as typed
   * until then.
   */
  export function InputPhone(
    options?: InputPhoneOptions,
  ): ComponentInfoSerialized<InputPhoneOptions> {
    return formComponent("dms-input-phone", options);
  }

  /**
   * A text input for an IBAN, a BIC, a VAT number or a company registration
   * number: it checks the value with the rule of its data type as it is
   * typed, and shows it as printed (an IBAN in groups of four) once read.
   */
  export function InputIdentifier(
    options: InputIdentifierOptions,
  ): ComponentInfoSerialized<InputIdentifierOptions> {
    return formComponent("dms-input-identifier", options);
  }

  /** The options of a select as radio buttons, a single one picked. */
  export function InputRadioGroup<T extends RadioGroupOptions>(
    options: T,
  ): ComponentInfoSerialized<T> {
    return formComponent("dms-radio-group", options);
  }

  /** The options of a select in a dropdown, one picked or several. */
  export function InputSelect<T extends SelectOptions>(
    options: T,
  ): ComponentInfoSerialized<T> {
    return formComponent("dms-input-select", options);
  }

  /** A picker of related rows, searched on the server (`RelationType`). */
  export function InputRelation<T extends RelationOptions>(
    options: T,
  ): ComponentInfoSerialized<T> {
    return formComponent("dms-input-relation", options);
  }

  /**
   * A picker over a table that references itself, browsed level by level
   * (`CascaderRelationType`).
   */
  export function InputCascader<T extends CascaderRelationOptions>(
    options: T,
  ): ComponentInfoSerialized<T> {
    return formComponent("dms-input-cascader", options);
  }

  /** A number picked on a slider. No data type shows it by default. */
  export function InputSlider(
    options?: SliderOptions,
  ): ComponentInfoSerialized<SliderOptions> {
    return formComponent("dms-input-slider", options);
  }

  /**
   * An on/off switch, which `BooleanType` shows by default. Off is an answer: a
   * required field shown as a switch accepts it.
   */
  export function InputSwitch(
    options?: BooleanControlOptions,
  ): ComponentInfoSerialized<BooleanControlOptions> {
    return formComponent("dms-input-switch", options);
  }

  /** A text field of several lines (`StringType({ textarea: true })`). */
  export function InputTextarea(
    options?: TextareaOptions,
  ): ComponentInfoSerialized<TextareaOptions> {
    return formComponent("dms-input-textarea", options);
  }

  /** A calendar drawn in the form itself; {@link DatePicker} opens one. */
  export function Calendar(
    options?: CalendarOptions,
  ): ComponentInfoSerialized<CalendarOptions> {
    return formComponent("dms-input-calendar", options);
  }

  /** A button showing the picked date, which opens a calendar (`DateType`). */
  export function DatePicker(
    options?: CalendarOptions,
  ): ComponentInfoSerialized<CalendarOptions> {
    return formComponent("dms-date-picker", options);
  }

  /**
   * Two date pickers side by side, the first and the last day. The value is the
   * pair `[start, end]`, where a {@link DatePicker} with `range` holds
   * `{ start, end }`.
   */
  export function DatePickerRange(
    options?: DatePickerRangeOptions,
  ): ComponentInfoSerialized<DatePickerRangeOptions> {
    return formComponent("dms-date-picker-range", options);
  }

  /** A postal address, one field per part of it (`AddressType`). */
  export function InputAddress<T extends AddressOptions>(
    options?: T,
  ): ComponentInfoSerialized<T> {
    return formComponent("dms-input-address", options);
  }

  /** An editor of formatted text, whose value is HTML (`RichTextType`). */
  export function RichText(
    options?: RichTextOptions,
  ): ComponentInfoSerialized<RichTextOptions> {
    return formComponent("dms-rich-text", options);
  }

  /** An upload field, whose value is the key of the stored file (`FileType`). */
  export function File(
    options?: FileOptions,
  ): ComponentInfoSerialized<FileOptions> {
    return formComponent("dms-input-file", options);
  }

  /**
   * An upload field previewing its images. Its value is an `ImageValue`: the key
   * of the stored file, its alternative text and whether it is the main image
   * (`ImageType`).
   */
  export function Image(
    options?: ImageOptions,
  ): ComponentInfoSerialized<ImageOptions> {
    return formComponent("dms-input-image", options);
  }
}

declare module "./types/watch" {
  interface WatchFunctionParamMap {
    [FormFunctions.SET_FIELD_DISABLED]: {
      /** Id of the field. */
      targetField: string;
      setDisabled: boolean;
    };
    [FormFunctions.SET_FIELD_HIDDEN]: {
      /** Id of the field. */
      targetField: string;
      setHidden: boolean;
    };
    [FormFunctions.SET_FIELD_REQUIRED]: {
      /** Id of the field. */
      targetField: string;
      setRequired: boolean;
    };
    [FormFunctions.SET_FIELD_VALUE]: SetFieldValueParams;
  }
}
