import type {
  DataType,
  DataTypeFormatter,
} from "#dms-core/app/composables/data-types/useDataType";
import { isObject, isString } from "#dms-core/app/utils/type-check";
import UIcon from "@nuxt/ui/runtime/vue/components/Icon.vue";
import { childOf, dayTimeZone, readRowTone, type Row } from "./cellHelpers";
import {
  dateFilterEditorValue,
  numberFilterEditorValue,
} from "../table/utils/filterEditorValue";
import { formatDuration } from "#dms-core/app/utils/formatter";
import { useDefaultCurrency } from "#dms-core/app/composables/useDefaultCurrency";
import { moneyUnitOf } from "#dms-core/app/utils/money";
import { withNumberSuffix } from "./numberSuffix";
import { phoneText } from "./phoneFormat";
import {
  formatIdentifier,
  type IdentifierKind,
} from "../../utils/legalIdentifier";
import { DMS_TONE_TEXT } from "../../utils/tone";
import { getAppTranslation } from "../../../../../dms-core/app/composables/translation/useTranslation";

type CellOptions = Parameters<DataTypeFormatter>[2];

type CellValue = Parameters<DataTypeFormatter>[0];

const convertToBoolean = (value: CellValue): boolean =>
  parse(String(value)) === true;

const getBooleanLabel = (value: CellValue): string => {
  const { processI18n } = getAppTranslation();
  return convertToBoolean(value)
    ? processI18n("$dms.table.filter.boolean.checked")
    : processI18n("$dms.table.filter.boolean.unchecked");
};

function renderBoolean(value: CellValue) {
  const boolValue = convertToBoolean(value);
  return h("div", { class: "flex items-center gap-1" }, [
    h(UIcon, { name: boolValue ? "i-ph-check-circle" : "i-ph-x-circle" }),
    h("span", getBooleanLabel(value)),
  ]);
}

function dateBoundsOf(value: CellValue): [unknown, unknown] {
  if (Array.isArray(value)) {
    const pair: unknown[] = value;
    return [pair[0], pair[1]];
  }
  const bounds: { start?: unknown; end?: unknown } = value ?? {};
  return [bounds.start, bounds.end];
}

const isDateRange = (value: CellValue, options: CellOptions): boolean =>
  Array.isArray(value)
    ? isObject(options) && options !== null && options.range === true
    : isObject(value) && value !== null && "start" in value;

/** Every date a value holds: one, both ends of a range, or each of a list. */
function formatDates(
  value: CellValue,
  locale: string,
  options: CellOptions,
  format: Intl.DateTimeFormatOptions,
): string {
  const { t } = getAppTranslation();
  const zoned = { ...format, ...dayTimeZone(options) };
  const write = (date: CellValue) =>
    formatDate(date, locale, zoned) ?? t("dms.date.undefined");
  if (isDateRange(value, options)) {
    return dateBoundsOf(value).map(write).join(" - ");
  }
  return Array.isArray(value) && value.length > 0
    ? value.map(write).join(", ")
    : write(value);
}

const CALENDAR_DAY = /^\d{4}-\d{2}-\d{2}$/;

const LONG_DATE_FORMAT: Intl.DateTimeFormatOptions = {
  day: "2-digit",
  month: "long",
  year: "numeric",
};

const FILTER_DAY_FORMAT: Intl.DateTimeFormatOptions = {
  ...LONG_DATE_FORMAT,
  timeZone: "UTC",
};

/**
 * The date a filter compares with: a day picked without a time is that day in
 * every time zone, an instant is written in the reader's.
 */
function formatFilterDate(value: CellValue, locale: string): string {
  const { t } = getAppTranslation();
  const isDay = isString(value) && CALENDAR_DAY.test(value);
  return (
    formatDate(value, locale, isDay ? FILTER_DAY_FORMAT : undefined) ??
    t("dms.date.undefined")
  );
}

/** Every date a filter compares with: one, both ends of a range, or each of a list. */
function formatFilterDates(
  value: CellValue,
  locale: string,
  options: CellOptions,
): string {
  if (isDateRange(value, options)) return formatDateBetween(value, locale);
  return Array.isArray(value)
    ? value.map((day) => formatFilterDate(day, locale)).join(", ")
    : formatFilterDate(value, locale);
}

function formatDateBetween(value: CellValue, locale: string): string {
  const [start, end] = dateBoundsOf(value);
  return `${formatFilterDate(start, locale)} - ${formatFilterDate(end, locale)}`;
}

function formatAddress(value: CellValue): string {
  if (!value || !isObject(value)) return " ";

  const { processI18n } = getAppTranslation();
  const addr = value;
  const countryName = addr.countryCode
    ? processI18n(`$country.${String(addr.countryCode)}`)
    : addr.countryCode;
  const number = [addr.houseNumber, addr.boxNumber].filter(Boolean).join("/");
  const street = [addr.streetName, number].filter(Boolean).join(" ");
  const parts = [
    street,
    addr.addressLine2,
    [addr.postalCode, addr.city].filter(Boolean).join(" "),
    addr.countrySubdivision,
    countryName,
  ].filter(Boolean);
  return parts.join(", ");
}

interface TextOptions {
  /** Row field holding the text's tone. */
  toneField?: string;
}

/**
 * `string`: the value as written, in the tone the row gives (`toneField`) when
 * it gives one; a row without one keeps the bare value, as a string column
 * always drew it. An empty one is `null`: a cell rendering `""` as its root
 * leaves no node in the server's HTML, which the browser hydrates as a
 * mismatch, where `null` renders a placeholder both sides agree on.
 */
function renderText(
  value: CellValue,
  _locale: string,
  options?: CellOptions,
  row?: Row,
): ReturnType<DataTypeFormatter> {
  if (value === "") return null;
  const opts: TextOptions = options ?? {};
  const tone = readRowTone(row, opts.toneField);
  if (!tone) return value;

  return h("span", { class: DMS_TONE_TEXT[tone] }, [childOf(value)]);
}

const IDENTIFIER_KINDS: readonly IdentifierKind[] = [
  "iban",
  "bic",
  "vat_number",
  "company_number",
];

/**
 * An identifier as it is printed (an IBAN in groups of four, a company
 * number as its country writes it), read with its input's `country`.
 */
function formatIdentifierCell(
  value: CellValue,
  identifier: IdentifierKind,
  options: CellOptions,
): ReturnType<DataTypeFormatter> {
  if (value === "") return null;
  if (!isString(value)) return value;
  const country =
    isObject(options) && isString(options.country)
      ? options.country
      : undefined;
  return formatIdentifier(value, { identifier, country });
}

export const registerPrimitiveTypes = (
  registerDataType: (dataType: DataType) => void,
) => {
  registerDataType({
    id: "number",
    formatter: { default: withNumberSuffix(formatNumber) },
    filterEditorValue: numberFilterEditorValue,
  });
  registerDataType({
    id: "string",
    formatter: { default: renderText },
  });
  registerDataType({
    id: "phone",
    formatter: {
      default: (value) => {
        if (value === "") return null;
        return isString(value) ? phoneText(value) : value;
      },
    },
  });
  for (const identifier of IDENTIFIER_KINDS) {
    registerDataType({
      id: identifier,
      formatter: {
        default: (value, _locale, options) =>
          formatIdentifierCell(value, identifier, options),
      },
    });
  }
  registerDataType({
    id: "price",
    formatter: {
      default: withNumberSuffix((value, locale, options) =>
        formatPrice(
          value,
          locale,
          { ...options, unit: moneyUnitOf(options?.unit) },
          useDefaultCurrency(),
        ),
      ),
    },
    filterEditorValue: numberFilterEditorValue,
  });
  registerDataType({
    id: "percentage",
    formatter: { default: withNumberSuffix(formatPercentage) },
    filterEditorValue: numberFilterEditorValue,
  });
  registerDataType({
    id: "string_time",

    formatter: {
      default: (value, locale) =>
        isNumber(value)
          ? formatDuration(Number(value), locale, { precision: "rounded" })
          : value,
    },
  });
};

const CELL_DATE_FORMAT: Intl.DateTimeFormatOptions = {
  day: "2-digit",
  month: "short",
  year: "numeric",
};

export const registerDateType = (
  registerDataType: (dataType: DataType) => void,
) => {
  registerDataType({
    id: "date",
    formatter: {
      default: (value, locale, options) =>
        formatDates(value, locale, options, LONG_DATE_FORMAT),
      cell: (value, locale, options) =>
        formatDates(value, locale, options, CELL_DATE_FORMAT),
      is: formatFilterDates,
      is_not: formatFilterDates,
      less_than: formatFilterDate,
      greater_than: formatFilterDate,
      is_between: formatDateBetween,
    },
    filterEditorValue: dateFilterEditorValue,
  });
};

export const registerBooleanType = (
  registerDataType: (dataType: DataType) => void,
) => {
  registerDataType({
    id: "boolean",
    formatter: {
      default: (value, _locale) => renderBoolean(value),
      is: getBooleanLabel,
      is_not: getBooleanLabel,
    },
  });
};

export const registerAddressType = (
  registerDataType: (dataType: DataType) => void,
) => {
  registerDataType({
    id: "address",
    formatter: {
      default: (value, _locale) => formatAddress(value),
    },
  });
};
