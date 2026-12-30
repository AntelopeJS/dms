import { isObject, isString } from "#dms-core/app/utils/type-check";
import {
  fromDate,
  parseDate,
  toCalendarDate,
  type CalendarDate,
  type CalendarDateTime,
  type ZonedDateTime,
} from "@internationalized/date";

/** A day as the calendar holds it, with or without a time of day. */
export type CalendarValue = CalendarDate | CalendarDateTime | ZonedDateTime;

export interface StrictDateRange {
  start?: CalendarValue;
  end?: CalendarValue;
}

export interface StringDateRange {
  start?: string;
  end?: string;
}

export interface NativeDateRange {
  start?: Date;
  end?: Date;
}

export type CalendarDateValue =
  | CalendarValue
  | StrictDateRange
  | StringDateRange
  | NativeDateRange
  | string
  | (string | Date | CalendarValue)[]
  | null
  | undefined;

export type EmittedCalendarValue =
  | string
  | { start: string | undefined; end: string | undefined }
  | string[]
  | null
  | undefined;

type RawCalendarInput = Parameters<typeof isObject>[0];

function isCalendarObject(value: RawCalendarInput): value is CalendarValue {
  return (
    isObject(value) &&
    value !== null &&
    "year" in value &&
    "month" in value &&
    "day" in value
  );
}

function isCalendarEntryList(
  value: RawCalendarInput,
): value is Array<string | Date | CalendarValue> {
  return Array.isArray(value);
}

function toIsoString(value: string | Date | CalendarValue | undefined): string {
  if (value === undefined) return "";
  if (isString(value)) return value;
  if (value instanceof Date) return value.toISOString();
  return value.toString();
}

export function convertIsoStringToCalendarDate(value: string): CalendarDate {
  const [date = value] = value.split("T");
  return parseDate(date);
}

export function convertToCalendarDate(
  value: string | Date | CalendarValue,
): CalendarValue;
export function convertToCalendarDate(
  value: string | Date | CalendarValue | undefined,
): CalendarValue | undefined;
export function convertToCalendarDate(
  value: string | Date | CalendarValue | undefined,
): CalendarValue | undefined {
  if (isString(value)) {
    return convertIsoStringToCalendarDate(value);
  }
  if (value instanceof Date) {
    return toCalendarDate(fromDate(value, "UTC"));
  }
  return value;
}

export function convertDateRangeValue(
  rangeValue: StringDateRange | StrictDateRange | NativeDateRange,
): StrictDateRange {
  return {
    start: convertToCalendarDate(rangeValue.start),
    end: convertToCalendarDate(rangeValue.end),
  };
}

export function isDateRangeValue(
  value: RawCalendarInput,
): value is StringDateRange | StrictDateRange | NativeDateRange {
  return (
    isObject(value) && value !== null && "start" in value && "end" in value
  );
}

export function convertCalendarModelValue(
  value: CalendarDateValue,
): CalendarDateValue {
  if (isString(value)) {
    return convertIsoStringToCalendarDate(value);
  }
  if (isDateRangeValue(value)) {
    return convertDateRangeValue(value);
  }
  if (Array.isArray(value)) {
    return value.map((entry) => convertToCalendarDate(entry));
  }
  return value;
}

export function toBoundDate(
  value: string | undefined,
): CalendarDate | undefined {
  return value ? convertIsoStringToCalendarDate(value) : undefined;
}

export function forwardCalendarModelValue(
  value: RawCalendarInput,
  emitValue: (next: EmittedCalendarValue) => void,
): void {
  if (value === null || value === undefined || isString(value)) {
    emitValue(value);
  } else if (isCalendarEntryList(value)) {
    emitValue(value.map((date) => toIsoString(date)));
  } else if (isCalendarObject(value)) {
    emitValue(value.toString());
  } else if (isDateRangeValue(value)) {
    emitValue({
      start: value.start ? toIsoString(value.start) : undefined,
      end: value.end ? toIsoString(value.end) : undefined,
    });
  }
}
