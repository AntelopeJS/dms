import type { ComponentInfoSerialized } from "../component";
import type { DefaultDataTypes } from "./data-types/default-types";
import type { CompanyNumberCountry } from "./data-types/default/options";
import type {
  AxeOrientation,
  DefaultValue,
  EnumOption,
  MoneyUnit,
} from "./types";

/**
 * How wide a single-line input sits in its row. `"compact"` sizes it for a
 * short value (a count, a code: 11rem) from the `sm` breakpoint up, while a
 * phone keeps the full row; `"full"` fills the row. Left out, the input is
 * compact when its bounds keep the value short -- a number whose `min` /
 * `max` fit in 6 digits, a text whose `maxLength` is 16 or less -- and
 * fills the row otherwise.
 */
export type InputWidth = "compact" | "full";

export interface RichTextOptions {
  placeholder?: string;
}

export interface SelectOption {
  label: string;
  value: string | number;
  /** A line under the label, where the display shows one (cards, radio). */
  description?: string;
  disabled?: boolean;
  icon?: string;
  iconColor?: string;
  textColor?: string;
}

/** The text a boolean control shows beside it, or a card's title and body. */
export interface BooleanControlOptions {
  label?: string;
  description?: string;
}

export interface BooleanCardOptions extends BooleanControlOptions {
  icon?: string;
}

export interface ChoiceCardsOptions {
  items: SelectOption[];
  multiple?: boolean;
  /**
   * Cards per row once the field is 480px wide (one column below it), so
   * three options sit on one row instead of wrapping 2 + 1. Defaults to 2.
   */
  columns?: number;
}

export interface SegmentedSelectOptions {
  items: SelectOption[];
}

/** A field of the rows a repeater edits: one column. */
export interface RepeaterColumn {
  id: string;
  /** Eyebrow header of the column. */
  label?: string;
  /** Data type id of the field. */
  type?: string;
  component: ComponentInfoSerialized;
  required?: boolean;
  /** The cell's value in a row the user adds or `min` creates. */
  defaultValue?: DefaultValue;
}

export interface RepeaterOptions {
  columns: RepeaterColumn[];
  /** Rows reordered by a drag handle. */
  sortable?: boolean;
  min?: number;
  max?: number;
  /** Label of the "+ Add …" button (i18n key or literal). */
  addLabel?: string;
}

/** The value column of a key-value editor. */
export interface KeyValueColumn {
  type?: string;
  component: ComponentInfoSerialized;
}

export interface KeyValueOptions {
  value: KeyValueColumn;
  /** Each pair has a box turning it on or off. */
  toggleable?: boolean;
  addLabel?: string;
  keyLabel?: string;
  valueLabel?: string;
}

export interface SecretOptions {
  revealable?: boolean;
  copyable?: boolean;
  /** POSTed (after a confirmation) to get a new value, `{ value }`. */
  rotateUrl?: string;
  placeholder?: string;
}

export interface CopyableTextOptions {
  placeholder?: string;
}

/** A suggestion of a code editor's autocomplete. */
export interface CodeCompletion {
  label: string;
  detail?: string;
  icon?: string;
}

export interface CodeOptions {
  language: string;
  lineNumbers?: boolean;
  minLines?: number;
  maxLines?: number;
  /** GET, answering `{ items: CodeCompletion[] }` or a list of them. */
  completionsUrl?: string;
  completions?: CodeCompletion[];
  placeholder?: string;
}

export interface TagsOptions {
  itemType?: string;
  max?: number;
  suggestions?: string[];
  placeholder?: string;
}

export interface InputEmailOptions {
  placeholder?: string;
}

export interface InputColorOptions {
  placeholder?: string;
}

export interface InputPasswordOptions {
  placeholder?: string;
  minLength?: number;
  confirmPassword?: boolean;
  confirmPlaceholder?: string;
}

export interface InputNumberOptions {
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  /** Unit written after the field ("days"): an i18n key with `$`, or a literal. */
  suffix?: string;
  /** ISO 4217 code of a price field; unset, the DMS config's `currency`, else EUR. */
  currency?: string;
  /** How a price field stores amounts; `"minor"` shows 1234 as 12.34 in EUR. */
  unit?: MoneyUnit;
  /**
   * `InputNumber` only. By default (`true`) a value typed outside `min` /
   * `max` is clamped into range when the field loses focus. `false` keeps
   * it as typed and shows "too small" / "too large" under the field, which
   * blocks the submit; the steppers still stop at the bounds.
   */
  clamp?: boolean;
  /** See {@link InputWidth}: `"compact"` for a short number with no `max`. */
  width?: InputWidth;
}

export interface InputTimeOptions {
  min?: number;
  max?: number;
  placeholder?: string;
}

export interface InputPhoneOptions {
  placeholder?: string;
  requiredPrefix?: boolean;
  defaultCountry?: string;
}

/** A legal or bank identifier `InputIdentifier` reads. */
export type IdentifierKind = "iban" | "bic" | "vat_number" | "company_number";

/**
 * The options of `InputIdentifier`, by `identifier`: which identifier the
 * field holds, and so which rule it checks. A company number needs its
 * `country`; only a VAT number takes a `defaultCountry`.
 */
export type InputIdentifierOptions =
  | {
      identifier: "iban" | "bic";
      placeholder?: string;
      defaultCountry?: never;
      country?: never;
    }
  | {
      identifier: "vat_number";
      placeholder?: string;
      /** The country a number typed without its code is read in. */
      defaultCountry?: string;
      country?: never;
    }
  | {
      identifier: "company_number";
      placeholder?: string;
      defaultCountry?: never;
      /** The country whose register the number belongs to. */
      country: CompanyNumberCountry;
    };

export interface InputTextOptions {
  placeholder?: string;
  maxLength?: number;
  minLength?: number;
  /** Shows the characters typed, out of `maxLength` when set ("4 / 60"). */
  showCount?: boolean;
  /** See {@link InputWidth}. */
  width?: InputWidth;
  /**
   * How the value reads where it is shown, not edited: a URL as the image
   * it points to (`UrlType`'s `preview`). The input itself ignores it.
   */
  preview?: "avatar" | "image";
}

export interface RadioGroupOptions {
  items: SelectOption[];
  orientation?: EnumOption<AxeOrientation>;
}

export interface SelectOptions {
  items: SelectOption[];
  placeholder?: string;
  multiple?: boolean;
  deselectable?: boolean;
}

export interface SliderOptions {
  min?: number;
  max?: number;
  step?: number;
}

export interface TextareaOptions {
  placeholder?: string;
  rows?: number;
  maxLength?: number;
  /** Shows the characters typed, out of `maxLength` when set ("4 / 60"). */
  showCount?: boolean;
}

export interface CalendarOptions {
  range?: boolean;
  multiple?: boolean;
  minDate?: string;
  maxDate?: string;
}

export interface DatePickerRangeOptions {
  minDate?: string;
  maxDate?: string;
}

export interface AddressOptions {
  placeholder?: {
    streetName?: string;
    houseNumber?: string;
    boxNumber?: string;
    addressLine2?: string;
    postalCode?: string;
    city?: string;
    countrySubdivision?: string;
    countryCode?: string;
  };
  /**
   * Address autocomplete (defaults to the public Photon geocoder when
   * enabled). Set `url` to use a self-hosted / alternative provider.
   */
  autocomplete?: DefaultDataTypes.AddressAutocomplete;
  /**
   * ISO 3166-1 alpha-2 code shown while the address has no country, and
   * whose places the suggestions list first.
   */
  defaultCountry?: string;
}

export interface FileOptions {
  multiple?: boolean;
  constraints?: {
    maxSize?: number;
    allowedMimetypes?: string[];
  };
  path?: string;
  storage?: string;
  attachmentField?: string;
  visibility?: "private" | "public";
}

/**
 * Client-side downscaling applied before upload. `cover` crops the image
 * (centered) to the `maxWidth`/`maxHeight` aspect ratio before scaling down,
 * `contain` (default) only scales down while preserving the source ratio.
 * Images already within bounds are uploaded untouched; this is a UX-level
 * bound, not a server-enforced guarantee.
 */
export interface ImageResizeOptions {
  maxWidth: number;
  maxHeight: number;
  fit?: "cover" | "contain";
}

export interface ImageOptions extends FileOptions {
  max?: number;
  resize?: ImageResizeOptions;
}
