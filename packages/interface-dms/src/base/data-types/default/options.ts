/** Stable built-in data-type options. @packageDocumentation */
import { FormComponents } from "../../form-schema";
import type { MoneyUnit } from "../../types/money";
import { BooleanDisplay, SelectDisplay } from "./inputs";

/**
 * The options `NumberType` and `PercentageType` take. The value of a percentage
 * is a fraction, and `min` and `max` count in it too: `0.5` is 50%.
 */
export type NumberTypeOptions = {
  /** Lowest value accepted. `PriceType` and `PercentageType` default to 0. */
  min?: number;
  /** Highest value accepted. `PercentageType` defaults to 1, which is 100%. */
  max?: number;
  /**
   * What the steppers and the arrow keys add; a value between two steps is
   * accepted. `PercentageType` counts it in percent, 0.01 by default, unlike
   * `min` and `max`.
   */
  step?: number;
  /** i18n key with `$`, or a literal. */
  placeholder?: string;
  /**
   * Unit written after the value ("days", "seats"): after the form field,
   * and after the number in table cells, cards and read-only fields. An
   * i18n key with `$`, or a literal. The value stays a bare number.
   * `PercentageType` ignores it and keeps its `%`.
   */
  suffix?: string;
  /**
   * How wide the form field sits in its row (`"compact"` / `"full"`); left
   * out, it is compact when `min` / `max` fit in 6 digits. See
   * {@link FormComponents.InputWidth}.
   */
  width?: FormComponents.InputWidth;
  /** Text a table cell or a card shows for no value, `-` by default. */
  fallback?: string;
};

/**
 * The options `PriceType` takes. `min` defaults to 0 and `step` to 1, one minor
 * unit, or to 0.01 when `unit` is `"major"`.
 */
export type PriceTypeOptions = NumberTypeOptions & {
  /**
   * ISO 4217 code of the amount ("USD", "GBP"): the currency table cells,
   * cards, footer sums and read-only fields write it in. Left out, amounts
   * are written in the project's currency (`currency` of the DMS config,
   * euros when it sets none), and so they are for a code that is not three
   * letters.
   */
  currency?: string;
  /**
   * Reads the currency from the rows instead of stating it: the one ISO 4217
   * code that `column`, a column of the table the field belongs to, holds in
   * every row the caller may list, read when a table view serves the page.
   * Amounts are written in the project's currency when the column holds
   * several codes, none, or cannot be read. `currency` wins when both are given.
   */
  currencyFrom?: { column: string };
  /**
   * How the amounts are stored (see {@link MoneyUnit}). Defaults to
   * `"minor"`: the value is a whole number of minor units (1234 is €12.34),
   * `min`, `max` and `step` count minor units too, the form field reads and
   * writes the amount in the main unit, and a value with a fraction of a
   * minor unit is refused, never rounded. `"major"` keeps a decimal amount
   * (12.34) as it is. A table column that leaves it out is named in a startup
   * warning.
   */
  unit?: MoneyUnit;
};

export type StringTypeOptions = {
  /** i18n key with `$`, or a literal. */
  placeholder?: string;
  /** Most characters. A longer text is refused. */
  maxLength?: number;
  /** Fewest characters. A shorter text is refused. */
  minLength?: number;
  /**
   * Shows the characters typed in the form field, out of `maxLength` when
   * set ("4 / 60"). Defaults to `false`.
   */
  showCount?: boolean;
  /** Edits the text in a field of several lines. */
  textarea?: boolean;
  /** Lines a `textarea` shows, 3 by default. */
  rows?: number;
  /**
   * A value to read and copy, not to edit (a webhook URL): shown read-only
   * with a copy button. `formSchema` leaves it out, unless the field sets an
   * `inputComponent` that edits it.
   */
  copyable?: boolean;
  /**
   * How wide a single-line form field sits in its row (`"compact"` /
   * `"full"`); left out, it is compact when `maxLength` is 16 or less. See
   * {@link FormComponents.InputWidth}.
   */
  width?: FormComponents.InputWidth;
  /** Text a table cell or a card shows for no value, `-` by default. */
  fallback?: string;
};

export type DateTypeOptions = {
  /**
   * A span of dates: the value is `{ start, end }`, end on or after start.
   * A pair `[start, end]` is read too and validates to the same object.
   */
  range?: boolean;
  /** Several dates: the value is the list of them. */
  multiple?: boolean;
  /**
   * The value is a day with no time, as the date picker writes it: midnight
   * UTC. Its cells, cards, day or week groups and audit log values show that
   * day to every reader. Left out, they show the moment stored in the reader's
   * time zone, so a day picked in a form reads as the day before west of UTC.
   */
  dayOnly?: boolean;
  /** First date accepted, an ISO date (`2026-01-31`). */
  minDate?: string;
  /**
   * Last date accepted, an ISO date (`2026-01-31`). It is read as midnight UTC,
   * so a value with a later time on that day is refused.
   */
  maxDate?: string;
  /** Text a table cell or a card shows for no value, `-` by default. */
  fallback?: string;
};

export type BooleanTypeOptions = {
  /**
   * `switch` (default), `checkbox` (required, it must be ticked: an
   * agreement), or `card`: a bordered row with an icon, a title (`label`)
   * and a text (`description`), for a choice that deserves more than a bare
   * switch.
   */
  display?: BooleanDisplay;
  /** Icon of the card. */
  icon?: string;
  /** Text beside the switch or the box, or the card's title. */
  label?: string;
  /** Text under the label, in the control. */
  description?: string;
  /** Text a table cell or a card shows for no value, `-` by default. */
  fallback?: string;
};

export type SelectTypeOptions = {
  /**
   * The options to pick from. A value that is not one of theirs is refused. An
   * empty list refuses every value, unless `itemsFrom` is set.
   */
  items: FormComponents.SelectOption[];
  /**
   * Reads the options from the rows instead of listing them in `items`
   * (left `[]`): the values `column`, a column of the table the field
   * belongs to, holds in the rows the caller may list, read when a table view
   * serves the page, each labelled and drawn in a tone by the DMS's status
   * rules. A column holding more than 25 values, or that cannot be read,
   * shows its values plain, and so does a `multiple` column whose rows hold
   * more than 1,000 distinct lists. Any text is a valid value.
   */
  itemsFrom?: { column: string };
  /**
   * i18n key with `$`, or a literal. Shown by the `dropdown` display and by a
   * filter.
   */
  placeholder?: string;
  /** Several options can be picked, and the value is the list of theirs. */
  multiple?: boolean;
  /**
   * Picking the selected option again clears the value. On by default. Read by
   * the `dropdown` display and by a filter, and ignored with `multiple`.
   */
  deselectable?: boolean;
  /**
   * `dropdown` (default); `cards`, a card per option with its `description`
   * (one or several picked); `segmented`, the options side by side; `radio`,
   * a list of radio buttons. `segmented` and `radio` pick one: a `multiple`
   * select shows cards instead.
   */
  display?: SelectDisplay;
  /**
   * Cards per row of the `cards` display, once the field is 480px wide.
   * Defaults to 2; ignored by the other displays.
   */
  columns?: number;
  /** Text a table cell or a card shows for no value, `-` by default. */
  fallback?: string;
};

export type EmailTypeOptions = {
  /** i18n key with `$`, or a literal. */
  placeholder?: string;
  /** Text a table cell or a card shows for no value, `-` by default. */
  fallback?: string;
};

export type ColorTypeOptions = {
  /** i18n key with `$`, or a literal. Defaults to `#rrggbb`. */
  placeholder?: string;
  /** Text a table cell or a card shows for no value, `-` by default. */
  fallback?: string;
};

export type PasswordTypeOptions = {
  /** i18n key with `$`, or a literal. */
  placeholder?: string;
  /** Fewest characters. A shorter password is refused. */
  minLength?: number;
  /**
   * Shows a second input to type the password again. A difference between the
   * two blocks the submit; only the first is sent.
   */
  confirmPassword?: boolean;
  /** Placeholder of the second input (i18n key or literal). */
  confirmPlaceholder?: string;
  /** Text a table cell or a card shows for no value, `-` by default. */
  fallback?: string;
};

export type UrlTypeOptions = {
  /** i18n key with `$`, or a literal. */
  placeholder?: string;
  /** Text a table cell or a card shows for no value, `-` by default. */
  fallback?: string;
  /**
   * Shown read-only (a table cell, an expanded row, a record's details),
   * the URL is drawn as the image it points to instead of a link: `avatar`
   * a round thumbnail, `image` a framed one. A remote photo (a profile
   * picture) then reads as a picture; the form still edits it as text.
   */
  preview?: "avatar" | "image";
};

/**
 * The options `PhoneType` takes. With neither `requiredPrefix` nor
 * `defaultCountry`, any text is accepted and stored as typed.
 */
export type PhoneTypeOptions = {
  /** i18n key with `$`, or a literal. */
  placeholder?: string;
  /**
   * Only international numbers ("+32 ...", "0032 ...") are valid; a national
   * number is refused, even in the `defaultCountry`. Valid values are stored in
   * E.164 ("+32494669443").
   */
  requiredPrefix?: boolean;
  /**
   * ISO 3166-1 alpha-2 code ("BE") a number typed without a "+" or "00"
   * prefix is read in, and the country the input selects first. Valid values
   * are stored in E.164 ("+32494669443").
   */
  defaultCountry?: string;
  /** Text a table cell or a card shows for no value, `-` by default. */
  fallback?: string;
};

export type IbanTypeOptions = {
  /** i18n key with `$`, or a literal. */
  placeholder?: string;
  /** Text a table cell or a card shows for no value, `-` by default. */
  fallback?: string;
};

export type BicTypeOptions = {
  /** i18n key with `$`, or a literal. */
  placeholder?: string;
  /** Text a table cell or a card shows for no value, `-` by default. */
  fallback?: string;
};

export type VatNumberTypeOptions = {
  /** i18n key with `$`, or a literal. */
  placeholder?: string;
  /**
   * ISO 3166-1 alpha-2 code ("BE") a number typed without its country's
   * code is read in; without it such a number is refused. Valid values are
   * stored as VIES writes them ("BE0123456749").
   */
  defaultCountry?: string;
  /** Text a table cell or a card shows for no value, `-` by default. */
  fallback?: string;
};

/** A country whose company registration number `CompanyNumberType` reads. */
export type CompanyNumberCountry = "BE" | "FR";

export type CompanyNumberTypeOptions = {
  /**
   * The register the number belongs to: `"BE"` an enterprise number of the
   * Crossroads Bank for Enterprises (ten digits), `"FR"` a SIREN (nine
   * digits). Valid values are stored as digits only.
   */
  country: CompanyNumberCountry;
  /** i18n key with `$`, or a literal. */
  placeholder?: string;
  /** Text a table cell or a card shows for no value, `-` by default. */
  fallback?: string;
};

export type RichTextTypeOptions = {
  /** Has no effect: the rich text editor shows no placeholder. */
  placeholder?: string;
  /** Text a table cell or a card shows for no value, `-` by default. */
  fallback?: string;
};

export type StringTimeTypeOptions = {
  /** i18n key with `$`, or a literal. */
  placeholder?: string;
  /** Shortest duration accepted, in milliseconds. */
  min?: number;
  /** Longest duration accepted, in milliseconds. */
  max?: number;
  /** Text a table cell or a card shows for no value, `-` by default. */
  fallback?: string;
};
