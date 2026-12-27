import { readableNumberFormat } from "#dms-core/app/utils/formatter";
import { amountInMajorUnit, type MoneyUnit } from "#dms-core/app/utils/money";
import { isObject } from "#dms-core/app/utils/type-check";
import type { ValueFormat, ValuePrecision } from "./types";

const PERCENT_DIVISOR = 100;
const CURRENCY_FRACTION_DIGITS = 0;
const PERCENT_FRACTION_DIGITS = 1;
const COMPACT_FRACTION_DIGITS = 1;
const DEFAULT_LOCALE = "en";
const DEFAULT_CURRENCY = "EUR";

const CURRENCY_PART_TYPE = "currency";
const PERCENT_PART_TYPE = "percent";
const COMPACT_PART_TYPE = "compact";

const IDENTITY = (value: number) => value;
const TO_PERCENT_RATIO = (value: number) => value / PERCENT_DIVISOR;

interface NumberFormatConfig {
  transform: (value: number) => number;
  options: (currency: string) => Intl.NumberFormatOptions;
  unitPartType: string | null;
}

const NUMBER_FORMAT_CONFIGS: Record<ValueFormat, NumberFormatConfig> = {
  number: {
    transform: IDENTITY,
    options: () => ({}),
    unitPartType: null,
  },
  currency: {
    transform: IDENTITY,
    options: (currency) => ({
      style: "currency",
      currency,
      maximumFractionDigits: CURRENCY_FRACTION_DIGITS,
    }),
    unitPartType: CURRENCY_PART_TYPE,
  },
  percent: {
    transform: TO_PERCENT_RATIO,
    options: () => ({
      style: "percent",
      maximumFractionDigits: PERCENT_FRACTION_DIGITS,
    }),
    unitPartType: PERCENT_PART_TYPE,
  },
  compact: {
    transform: IDENTITY,
    options: () => ({
      notation: "compact",
      maximumFractionDigits: COMPACT_FRACTION_DIGITS,
    }),
    unitPartType: COMPACT_PART_TYPE,
  },
};

function resolveConfig(format: ValueFormat): NumberFormatConfig {
  return Object.hasOwn(NUMBER_FORMAT_CONFIGS, format)
    ? NUMBER_FORMAT_CONFIGS[format]
    : NUMBER_FORMAT_CONFIGS.number;
}

function precisionOptions(
  options: Intl.NumberFormatOptions,
  precision?: ValuePrecision,
): Intl.NumberFormatOptions {
  if (precision === undefined) return options;
  if (precision === "native") {
    return { ...options, maximumFractionDigits: undefined };
  }
  return {
    ...options,
    minimumFractionDigits: precision,
    maximumFractionDigits: precision,
  };
}

/** What a figure is written with besides its format, locale and currency. */
export interface ValueWriting {
  precision?: ValuePrecision;
  /** How a `"currency"` figure is stored: minor units unless `"major"`. */
  unit?: MoneyUnit;
}

function isWriting(
  writing: ValuePrecision | ValueWriting | undefined,
): writing is ValueWriting {
  return writing !== undefined && isObject(writing);
}

function writingOf(
  writing: ValuePrecision | ValueWriting | undefined,
): ValueWriting {
  return isWriting(writing) ? writing : { precision: writing };
}

function writtenNumber(
  value: number,
  config: NumberFormatConfig,
  format: ValueFormat,
  currency: string,
  unit?: MoneyUnit,
): number {
  const amount =
    format === "currency" ? amountInMajorUnit(value, unit, currency) : value;
  return config.transform(amount);
}

/**
 * Formats a chart value with the format's default fraction digits unless
 * precision is supplied (the fifth argument is the precision, or a
 * {@link ValueWriting}). A `"currency"` value counts minor units unless the
 * writing says `unit: "major"`.
 */
export function formatValue(
  value: number,
  format: ValueFormat = "number",
  locale = DEFAULT_LOCALE,
  currency = DEFAULT_CURRENCY,
  writing?: ValuePrecision | ValueWriting,
): string {
  const config = resolveConfig(format);
  const { precision, unit } = writingOf(writing);
  return readableNumberFormat(
    locale,
    precisionOptions(config.options(currency), precision),
  ).format(writtenNumber(value, config, format, currency, unit));
}

const DELTA_SIGN_DISPLAY = "exceptZero";

/**
 * Formats a percentage delta the way the current locale writes it — decimal
 * comma and non-breaking space in French, dot and tight percent in English —
 * with an explicit sign on anything but zero.
 */
export function formatDeltaPercent(
  delta: number,
  locale = DEFAULT_LOCALE,
): string {
  return readableNumberFormat(locale, {
    style: "percent",
    minimumFractionDigits: PERCENT_FRACTION_DIGITS,
    maximumFractionDigits: PERCENT_FRACTION_DIGITS,
    signDisplay: DELTA_SIGN_DISPLAY,
  }).format(TO_PERCENT_RATIO(delta));
}

export interface FormattedValueParts {
  value: string;
  /** The currency or the magnitude; a minus written before it comes with it (`-€`). */
  unit: string;
  unitIsPrefix: boolean;
}

/**
 * What a card prints where its figure would go when the query measured nothing.
 *
 * An em dash and not a zero: a zero is itself a measurement, so a card printing
 * one for a period with no rows in it states a result nobody computed. No unit
 * either — there is no quantity for it to qualify.
 */
export const ABSENT_VALUE_TEXT = "—";

export const ABSENT_VALUE_PARTS: FormattedValueParts = {
  value: ABSENT_VALUE_TEXT,
  unit: "",
  unitIsPrefix: false,
};

/** Splits the same formatted value into numeric and unit parts for KPI cards. */
export function formatValueParts(
  value: number,
  format: ValueFormat = "number",
  locale = DEFAULT_LOCALE,
  currency = DEFAULT_CURRENCY,
  writing?: ValuePrecision | ValueWriting,
): FormattedValueParts {
  const config = resolveConfig(format);
  if (!config.unitPartType) {
    return {
      value: formatValue(value, format, locale, currency, writing),
      unit: "",
      unitIsPrefix: false,
    };
  }

  const { precision, unit } = writingOf(writing);
  const parts = readableNumberFormat(
    locale,
    precisionOptions(config.options(currency), precision),
  ).formatToParts(writtenNumber(value, config, format, currency, unit));

  const isUnitPart = (part: Intl.NumberFormatPart) =>
    part.type === config.unitPartType;
  const firstUnitIndex = parts.findIndex(isUnitPart);
  const firstFigureIndex = parts.findIndex(
    (part) =>
      !isUnitPart(part) && part.type !== "minusSign" && part.type !== "literal",
  );
  const unitIsPrefix =
    firstUnitIndex !== -1 && firstUnitIndex < firstFigureIndex;
  const isWrittenWithUnit = (part: Intl.NumberFormatPart, index: number) =>
    isUnitPart(part) || (unitIsPrefix && index < firstUnitIndex);

  return {
    value: parts
      .filter((part, index) => !isWrittenWithUnit(part, index))
      .map((part) => part.value)
      .join("")
      .trim(),
    unit: parts
      .filter(isWrittenWithUnit)
      .map((part) => part.value)
      .join(""),
    unitIsPrefix,
  };
}
