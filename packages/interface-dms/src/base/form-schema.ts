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
  withFallbackLocale,
} from "./internal/form-schema-validation";

export * from "./form-block-schema";

/** Options of {@link adaptFieldValidationSchema}. */
export interface FieldValidationOptions {
  localized?: boolean;
  required?: boolean;
  /**
   * The language a localized field falls back to: a value holding any
   * language must hold this one, reported on `[fallbackLocale]`.
   */
  fallbackLocale?: string;
}

/**
 * Adapts a Zod schema to handle localization and optional/required state
 */
export function adaptFieldValidationSchema(
  baseSchema: z.ZodTypeAny,
  options: FieldValidationOptions,
): z.ZodTypeAny {
  let schema = baseSchema;

  if (options.localized) {
    schema = z.record(z.string(), schema);
    if (options.fallbackLocale) {
      schema = withFallbackLocale(schema, options.fallbackLocale);
    }
  }

  if (!options.required) {
    schema = schema.nullable().optional();
  } else if (schema instanceof z.ZodString) {
    schema = schema.min(1);
  } else if (schema instanceof z.ZodArray) {
    schema = schema.min(1);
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

export type FormSchemaSource = FormFieldOrGroup[] | FormProps | FormBuilder;

export function formSchema(
  source: FormSchemaSource,
): z.ZodObject<Record<string, z.ZodTypeAny>> {
  if (Array.isArray(source)) return buildFormSchema(source);
  if (isFormBuilder(source)) return buildFormSchema(source.fields);
  if (isFormProps(source)) return buildFormSchema(formEntries(source));
  throw new Error("formSchema: unsupported source");
}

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

export namespace FormComponents {
  /** See `InputWidth` of `base/form-component-options`. */
  export type InputWidth = ComponentOptions.InputWidth;
  export interface RichTextOptions extends ComponentOptions.RichTextOptions {}
  export interface SelectOption extends ComponentOptions.SelectOption {}
  /** The text a boolean control shows beside it, or a card's title and body. */
  export interface BooleanControlOptions
    extends ComponentOptions.BooleanControlOptions {}
  export interface BooleanCardOptions
    extends ComponentOptions.BooleanCardOptions {}
  export interface ChoiceCardsOptions
    extends ComponentOptions.ChoiceCardsOptions {}
  export interface SegmentedSelectOptions
    extends ComponentOptions.SegmentedSelectOptions {}
  /** A field of the rows a repeater edits: one column. */
  export interface RepeaterColumn extends ComponentOptions.RepeaterColumn {}
  export interface RepeaterOptions extends ComponentOptions.RepeaterOptions {}
  /** The value column of a key-value editor. */
  export interface KeyValueColumn extends ComponentOptions.KeyValueColumn {}
  export interface KeyValueOptions extends ComponentOptions.KeyValueOptions {}
  export interface SecretOptions extends ComponentOptions.SecretOptions {}
  export interface CopyableTextOptions
    extends ComponentOptions.CopyableTextOptions {}
  /** A suggestion of a code editor's autocomplete. */
  export interface CodeCompletion extends ComponentOptions.CodeCompletion {}
  export interface CodeOptions extends ComponentOptions.CodeOptions {}
  export interface TagsOptions extends ComponentOptions.TagsOptions {}
  export interface InputEmailOptions
    extends ComponentOptions.InputEmailOptions {}
  export interface InputColorOptions
    extends ComponentOptions.InputColorOptions {}
  export interface InputPasswordOptions
    extends ComponentOptions.InputPasswordOptions {}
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
  export interface RadioGroupOptions
    extends ComponentOptions.RadioGroupOptions {}
  export interface SelectOptions extends ComponentOptions.SelectOptions {}

  export interface RelationFilterBy extends RelationPickers.RelationFilterBy {}
  export interface RelationOptions extends RelationPickers.RelationOptions {}
  export interface CascaderRelationKeyMapping
    extends RelationPickers.CascaderRelationKeyMapping {}
  export interface CascaderRelationOptions
    extends RelationPickers.CascaderRelationOptions {}
  export interface SliderOptions extends ComponentOptions.SliderOptions {}
  export interface TextareaOptions extends ComponentOptions.TextareaOptions {}
  export interface CalendarOptions extends ComponentOptions.CalendarOptions {}
  export interface DatePickerRangeOptions
    extends ComponentOptions.DatePickerRangeOptions {}
  export interface AddressOptions extends ComponentOptions.AddressOptions {}
  export interface FileOptions extends ComponentOptions.FileOptions {}
  /** See `ImageResizeOptions` of `base/form-component-options`. */
  export interface ImageResizeOptions
    extends ComponentOptions.ImageResizeOptions {}
  export interface ImageOptions extends ComponentOptions.ImageOptions {}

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

  export function InputEmail(
    options?: InputEmailOptions,
  ): ComponentInfoSerialized<InputEmailOptions> {
    return formComponent("dms-input-email", options);
  }

  export function InputColor(
    options?: InputColorOptions,
  ): ComponentInfoSerialized<InputColorOptions> {
    return formComponent("dms-input-color", options);
  }

  export function InputPassword(
    options?: InputPasswordOptions,
  ): ComponentInfoSerialized<InputPasswordOptions> {
    return formComponent("dms-input-password", options);
  }

  export function InputNumber(
    options?: InputNumberOptions,
  ): ComponentInfoSerialized<InputNumberOptions> {
    return formComponent("dms-input-number", options);
  }
  export function InputPercentage(
    options?: InputNumberOptions,
  ): ComponentInfoSerialized<InputNumberOptions> {
    return formComponent("dms-input-percentage", options);
  }

  export function InputTime(
    options?: InputTimeOptions,
  ): ComponentInfoSerialized<InputTimeOptions> {
    return formComponent("dms-input-time", options);
  }

  export function InputText(
    options?: InputTextOptions,
  ): ComponentInfoSerialized<InputTextOptions> {
    return formComponent("dms-input-text", options);
  }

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

  export function InputRadioGroup<T extends RadioGroupOptions>(
    options: T,
  ): ComponentInfoSerialized<T> {
    return formComponent("dms-radio-group", options);
  }

  export function InputSelect<T extends SelectOptions>(
    options: T,
  ): ComponentInfoSerialized<T> {
    return formComponent("dms-input-select", options);
  }

  export function InputRelation<T extends RelationOptions>(
    options: T,
  ): ComponentInfoSerialized<T> {
    return formComponent("dms-input-relation", options);
  }

  export function InputCascader<T extends CascaderRelationOptions>(
    options: T,
  ): ComponentInfoSerialized<T> {
    return formComponent("dms-input-cascader", options);
  }

  export function InputSlider(
    options?: SliderOptions,
  ): ComponentInfoSerialized<SliderOptions> {
    return formComponent("dms-input-slider", options);
  }

  export function InputSwitch(
    options?: BooleanControlOptions,
  ): ComponentInfoSerialized<BooleanControlOptions> {
    return formComponent("dms-input-switch", options);
  }

  export function InputTextarea(
    options?: TextareaOptions,
  ): ComponentInfoSerialized<TextareaOptions> {
    return formComponent("dms-input-textarea", options);
  }

  export function Calendar(
    options?: CalendarOptions,
  ): ComponentInfoSerialized<CalendarOptions> {
    return formComponent("dms-input-calendar", options);
  }

  export function DatePicker(
    options?: CalendarOptions,
  ): ComponentInfoSerialized<CalendarOptions> {
    return formComponent("dms-date-picker", options);
  }

  export function DatePickerRange(
    options?: DatePickerRangeOptions,
  ): ComponentInfoSerialized<DatePickerRangeOptions> {
    return formComponent("dms-date-picker-range", options);
  }

  export function InputAddress<T extends AddressOptions>(
    options?: T,
  ): ComponentInfoSerialized<T> {
    return formComponent("dms-input-address", options);
  }

  export function RichText(
    options?: RichTextOptions,
  ): ComponentInfoSerialized<RichTextOptions> {
    return formComponent("dms-rich-text", options);
  }

  export function File(
    options?: FileOptions,
  ): ComponentInfoSerialized<FileOptions> {
    return formComponent("dms-input-file", options);
  }

  export function Image(
    options?: ImageOptions,
  ): ComponentInfoSerialized<ImageOptions> {
    return formComponent("dms-input-image", options);
  }
}

declare module "./types/watch" {
  interface WatchFunctionParamMap {
    [FormFunctions.SET_FIELD_DISABLED]: {
      targetField: string;
      setDisabled: boolean;
    };
    [FormFunctions.SET_FIELD_HIDDEN]: {
      targetField: string;
      setHidden: boolean;
    };
    [FormFunctions.SET_FIELD_REQUIRED]: {
      targetField: string;
      setRequired: boolean;
    };
    [FormFunctions.SET_FIELD_VALUE]: SetFieldValueParams;
  }
}
