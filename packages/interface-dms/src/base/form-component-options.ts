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
  /** Has no effect: the rich text editor shows no placeholder. */
  placeholder?: string;
}

/** One option of a select, whatever display shows it. */
export interface SelectOption {
  label: string;
  /**
   * What the field holds once the option is picked. `SelectType` accepts the
   * text form of its values only, so it refuses a number: write `"1"`.
   */
  value: string | number;
  /** A line under the label, where the display shows one (cards, radio). */
  description?: string;
  /** The option shows but cannot be picked. */
  disabled?: boolean;
  /**
   * Icon before the label. Radio buttons show none, nor does a table cell that
   * draws the option as a coloured pill.
   */
  icon?: string;
  /**
   * Colour name of the interface (`primary`, `success`), not a hex code. A
   * dropdown colours the icon with it. A table cell draws the option as a pill
   * of that colour, or of `textColor` when both are set.
   */
  iconColor?: string;
  /**
   * Colour name of the interface (`primary`, `success`), not a hex code. A
   * dropdown colours the label with it. A table cell draws the option as a
   * pill of that colour.
   */
  textColor?: string;
}

/** The text a boolean control shows beside it, or a card's title and body. */
export interface BooleanControlOptions {
  /** Shown beside the control, on top of the field's own `label`. */
  label?: string;
  /** Smaller text under `label`. */
  description?: string;
}

/** Options of `FormComponents.InputBooleanCard`. */
export interface BooleanCardOptions extends BooleanControlOptions {
  /** Icon at the start of the card. A phone does not show it. */
  icon?: string;
}

/** Options of `FormComponents.InputChoiceCards`. */
export interface ChoiceCardsOptions {
  items: SelectOption[];
  /** Several cards can be picked, and the value is the list of theirs. */
  multiple?: boolean;
  /**
   * Cards per row once the field is 480px wide (one column below it), so
   * three options sit on one row instead of wrapping 2 + 1. Defaults to 2.
   */
  columns?: number;
}

/** Options of `FormComponents.InputSegmentedSelect`, which picks a single option. */
export interface SegmentedSelectOptions {
  items: SelectOption[];
}

/** A field of the rows a repeater edits: one column. */
export interface RepeaterColumn {
  /** Key of the field in each row. */
  id: string;
  /** Eyebrow header of the column. */
  label?: string;
  /** Data type id of the field. */
  type?: string;
  /** Input of the cells. */
  component: ComponentInfoSerialized;
  /** A row is refused without a value in this column. */
  required?: boolean;
  /** The cell's value in a row the user adds or `min` creates. */
  defaultValue?: DefaultValue;
}

/** Options of `FormComponents.InputRepeater`. */
export interface RepeaterOptions {
  columns: RepeaterColumn[];
  /** Rows reordered by a drag handle. */
  sortable?: boolean;
  /**
   * Fewest rows. The form creates the missing ones as it opens, and rows
   * cannot be removed below it.
   */
  min?: number;
  /** Most rows. The add button disappears once they are reached. */
  max?: number;
  /** Label of the "+ Add …" button (i18n key or literal). */
  addLabel?: string;
}

/** The value column of a key-value editor. */
export interface KeyValueColumn {
  /** Data type id of the values. */
  type?: string;
  /** Input of the values. */
  component: ComponentInfoSerialized;
}

/** Options of `FormComponents.InputKeyValue`. */
export interface KeyValueOptions {
  value: KeyValueColumn;
  /** Each pair has a box turning it on or off. */
  toggleable?: boolean;
  /** Label of the add button (i18n key or literal). "Add a row" without it. */
  addLabel?: string;
  /** Header of the key column (i18n key or literal). "Name" without it. */
  keyLabel?: string;
  /** Header of the value column (i18n key or literal). "Value" without it. */
  valueLabel?: string;
}

/** Options of `FormComponents.InputSecret`. */
export interface SecretOptions {
  /**
   * Offers "Show", which reveals the value. Off here when left out;
   * `SecretType` turns it on.
   */
  revealable?: boolean;
  /**
   * Offers a button that copies the value. Off here when left out;
   * `SecretType` turns it on.
   */
  copyable?: boolean;
  /** POSTed (after a confirmation) to get a new value, `{ value }`. */
  rotateUrl?: string;
  placeholder?: string;
}

/** Options of `FormComponents.InputCopyableText`. */
export interface CopyableTextOptions {
  placeholder?: string;
}

/** A suggestion of a code editor's autocomplete. */
export interface CodeCompletion {
  /** The text matched as the user types and written once picked. */
  label: string;
  /** Shorter text beside `label`, such as a type. */
  detail?: string;
  icon?: string;
}

/** Options of `FormComponents.InputCode`. */
export interface CodeOptions {
  /** One of `CODE_LANGUAGES`. */
  language: string;
  /** A gutter numbering the lines. Defaults to `true`. */
  lineNumbers?: boolean;
  /** Height of the empty editor, in lines. Defaults to 6. */
  minLines?: number;
  /** Lines shown before the editor scrolls. Defaults to 20. */
  maxLines?: number;
  /** GET, answering `{ items: CodeCompletion[] }` or a list of them. */
  completionsUrl?: string;
  /** Suggested beside the language's keywords and `completionsUrl`'s. */
  completions?: CodeCompletion[];
  placeholder?: string;
}

/** Options of `FormComponents.InputTags`. */
export interface TagsOptions {
  /**
   * One of `TAG_ITEM_TYPES`, `"string"` by default. With `"email"` a tag is
   * put in lower case, and one that is no address blocks the submit.
   */
  itemType?: string;
  /** Most tags. The ones added past it are ignored. */
  max?: number;
  /** Offered as the user types. */
  suggestions?: string[];
  placeholder?: string;
}

export interface InputEmailOptions {
  placeholder?: string;
}

export interface InputColorOptions {
  /** Defaults to `#rrggbb`. */
  placeholder?: string;
}

export interface InputPasswordOptions {
  placeholder?: string;
  /** Not checked by the input itself: `PasswordType` checks it. */
  minLength?: number;
  /**
   * Shows a second input to type the password again. A difference between the
   * two blocks the submit; only the first is sent.
   */
  confirmPassword?: boolean;
  /** Placeholder of the second input (i18n key or literal). */
  confirmPlaceholder?: string;
}

/**
 * Options of `FormComponents.InputNumber` and `FormComponents.InputPercentage`. In a
 * percentage, `min`, `max` and `step` count percent (50 is 50%) while the
 * value stays a fraction (0.5).
 */
export interface InputNumberOptions {
  /** `InputPercentage` defaults to 0. */
  min?: number;
  /** `InputPercentage` defaults to 100. */
  max?: number;
  /**
   * What the steppers and the arrow keys add. It never rounds a typed value.
   * `InputPercentage` defaults to 0.01.
   */
  step?: number;
  placeholder?: string;
  /** Unit written after the field ("days"): an i18n key with `$`, or a literal. */
  suffix?: string;
  /** ISO 4217 code of a price field; unset, the DMS config's `currency`, else EUR. */
  currency?: string;
  /**
   * How a price field stores amounts; `"minor"` shows 1234 as 12.34 in EUR.
   * `min`, `max` and `step` then count minor units too, and an amount typed
   * with more decimals than the currency has is refused, never rounded. Left
   * out, the field holds the number as typed.
   */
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
  /** In milliseconds. A shorter duration is raised to it on leaving the field. */
  min?: number;
  /** In milliseconds. A longer duration is cut to it on leaving the field. */
  max?: number;
  placeholder?: string;
}

export interface InputPhoneOptions {
  placeholder?: string;
  /** Refuses a number typed without its country code ("+32", "0032"). */
  requiredPrefix?: boolean;
  /**
   * ISO 3166-1 alpha-2 code ("BE") of the country the selector starts on,
   * which reads a number typed without a country code. With neither this nor
   * `requiredPrefix`, any text is accepted.
   */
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
  /** Most characters. `StringType` checks it when the value is submitted. */
  maxLength?: number;
  /** Fewest characters. `StringType` checks it when the value is submitted. */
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

/** Options of `FormComponents.InputRadioGroup`. */
export interface RadioGroupOptions {
  items: SelectOption[];
  /** `vertical` by default. */
  orientation?: EnumOption<AxeOrientation>;
}

/** Options of `FormComponents.InputSelect`. */
export interface SelectOptions {
  items: SelectOption[];
  placeholder?: string;
  /** Several options can be picked, and the value is the list of theirs. */
  multiple?: boolean;
  /**
   * Picking the selected option again clears the value. On by default;
   * ignored with `multiple`, where a second pick always takes it off.
   */
  deselectable?: boolean;
}

/** Options of `FormComponents.InputSlider`. */
export interface SliderOptions {
  /** Defaults to 0. */
  min?: number;
  /** Defaults to 100. */
  max?: number;
  /** Defaults to 1. */
  step?: number;
}

/** Options of `FormComponents.InputTextarea`. */
export interface TextareaOptions {
  placeholder?: string;
  /**
   * Lines shown, 3 by default. Above 3 the field takes the full width of the
   * form, its label over it.
   */
  rows?: number;
  /** Most characters. `StringType` checks it when the value is submitted. */
  maxLength?: number;
  /** Shows the characters typed, out of `maxLength` when set ("4 / 60"). */
  showCount?: boolean;
}

/** Options of `FormComponents.Calendar` and `FormComponents.DatePicker`. */
export interface CalendarOptions {
  /** Picks a first and a last day. The value is `{ start, end }`. */
  range?: boolean;
  /** Picks several days. The value is the list of them. */
  multiple?: boolean;
  /** First day that can be picked, an ISO date (`2026-01-31`). */
  minDate?: string;
  /** Last day that can be picked, an ISO date (`2026-01-31`). */
  maxDate?: string;
}

export interface DatePickerRangeOptions {
  /** First day that can be picked, an ISO date (`2026-01-31`). */
  minDate?: string;
  /** Last day that can be picked, an ISO date (`2026-01-31`). */
  maxDate?: string;
}

/** Options of `FormComponents.InputAddress`. */
export interface AddressOptions {
  /** One text per part of the address; the DMS writes the ones left out. */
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
  /** Several files can be uploaded, and the value is the list of their keys. */
  multiple?: boolean;
  /** What a file must respect. The DMS checks it again as it is uploaded. */
  constraints?: {
    /** Largest file, in bytes. */
    maxSize?: number;
    /** MIME types accepted, a whole family (`image/*`) included. */
    allowedMimetypes?: string[];
  };
  /** Folder of the storage the uploads go to. */
  path?: string;
  /** Name of the file storage to use. The default storage without it. */
  storage?: string;
  /**
   * Identity of the field the uploads belong to, `<location>#<column>` for a
   * table column. A table view sets it on its columns, replacing any value.
   * Without one the DMS refuses the upload.
   */
  attachmentField?: string;
  /**
   * Who can read the uploads by their link: `public`, anyone; `private`, a
   * link that expires. Defaults to `private`.
   */
  visibility?: "private" | "public";
}

/**
 * Client-side downscaling applied before upload. `cover` crops the image
 * (centered) to the `maxWidth`/`maxHeight` aspect ratio before scaling down,
 * `contain` (default) only scales down while preserving the source ratio.
 * An image already within bounds is uploaded untouched, unless `cover` has to
 * crop it to that ratio; this is a UX-level bound, not a server-enforced
 * guarantee.
 */
export interface ImageResizeOptions {
  /** In pixels. */
  maxWidth: number;
  /** In pixels. */
  maxHeight: number;
  fit?: "cover" | "contain";
}

/**
 * Options of `FormComponents.Image`. Left out, `constraints.allowedMimetypes` accepts
 * any image.
 */
export interface ImageOptions extends FileOptions {
  /** Most images, with `multiple` only. */
  max?: number;
  /**
   * Shrinks an image before it is uploaded. `constraints.maxSize` then
   * applies to the shrunk file.
   */
  resize?: ImageResizeOptions;
}
