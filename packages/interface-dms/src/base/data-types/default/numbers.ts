/** Stable number, string and date data types. @packageDocumentation */
import type { RequestContext } from "@antelopejs/interface-api";
import type { FilterValue } from "@antelopejs/interface-data-api/metadata";
import type {
  ValueProxy,
  ValueProxyOrValue,
} from "@antelopejs/interface-database";
import { z } from "zod";
import { parseValue } from "../../../utils/internal/value-parser";
import { isString } from "../../../utils/internal/type-check";
import { FormComponents } from "../../form-schema";
import { DataType, RegisterDataType } from "../core";
import { whenValueSet } from "../internal/compare-types";
import { ownEntry } from "../../../internal/own-entry";
import { isCalendarDay } from "../../internal/calendar-time";
import { DefaultDataCompareTypes } from "../compare-types";
import {
  NumberTypeOptions,
  StringTypeOptions,
  DateTypeOptions,
} from "./options";

const DAY_LENGTH = 10;

/** Whether a day or an instant exists: `new Date` turns 30 February into 2 March. */
function isExistingDate(text: string): boolean {
  return (
    isCalendarDay(text.slice(0, DAY_LENGTH)) && !Number.isNaN(Date.parse(text))
  );
}

/**
 * The `number` data type. It filters with `is` (the default), `is_not`,
 * `greater_than`, `greater_than_or_equal_to`, `less_than`,
 * `less_than_or_equal_to`, `is_empty` and `is_not_empty`.
 *
 * @docsApi
 */
@RegisterDataType("number")
export class NumberType extends DataType {
  constructor(public readonly options: NumberTypeOptions = {}) {
    super(
      [
        DefaultDataCompareTypes.Is,
        DefaultDataCompareTypes.IsNot,
        DefaultDataCompareTypes.GreaterThan,
        DefaultDataCompareTypes.GreaterThanOrEqualTo,
        DefaultDataCompareTypes.LessThan,
        DefaultDataCompareTypes.LessThanOrEqualTo,
        DefaultDataCompareTypes.IsEmpty,
        DefaultDataCompareTypes.IsNotEmpty,
      ],
      DefaultDataCompareTypes.Is,
      options,
    );
  }

  protected defaultInputComponent() {
    return FormComponents.InputNumber({
      min: this.options.min,
      max: this.options.max,
      step: this.options.step,
      placeholder: this.options.placeholder,
      suffix: this.options.suffix,
      width: this.options.width,
    });
  }

  getValidation() {
    let schema = z.number();

    if (this.options.min !== undefined) {
      schema = schema.min(this.options.min);
    }
    if (this.options.max !== undefined) {
      schema = schema.max(this.options.max);
    }

    return schema;
  }
}

/**
 * The `string` data type. It filters with `contains` (the default), `is`,
 * `is_not`, `not_contains`, `is_empty` and `is_not_empty`.
 *
 * @docsApi
 */
@RegisterDataType("string")
export class StringType extends DataType {
  constructor(public readonly options: StringTypeOptions = {}) {
    super(
      [
        DefaultDataCompareTypes.Is,
        DefaultDataCompareTypes.IsNot,
        DefaultDataCompareTypes.Contains,
        DefaultDataCompareTypes.NotContains,
        DefaultDataCompareTypes.IsEmpty,
        DefaultDataCompareTypes.IsNotEmpty,
      ],
      DefaultDataCompareTypes.Contains,
      options,
    );
  }

  protected defaultInputComponent() {
    if (this.options.copyable) {
      return FormComponents.InputCopyableText({
        placeholder: this.options.placeholder,
      });
    }
    return this.editableInputComponent();
  }

  override filterComponents() {
    return { default: this.editableInputComponent() };
  }

  private editableInputComponent() {
    if (this.options.textarea) {
      return FormComponents.InputTextarea({
        placeholder: this.options.placeholder,
        maxLength: this.options.maxLength,
        rows: this.options.rows,
        showCount: this.options.showCount,
      });
    }

    return FormComponents.InputText({
      placeholder: this.options.placeholder,
      maxLength: this.options.maxLength,
      minLength: this.options.minLength,
      showCount: this.options.showCount,
      width: this.options.width,
    });
  }

  getValidation() {
    let schema = z.string();

    if (this.options.minLength !== undefined) {
      schema = schema.min(this.options.minLength);
    }
    if (this.options.maxLength !== undefined) {
      schema = schema.max(this.options.maxLength);
    }

    return schema;
  }
}

/** Before or after an instant: `less_than` / `greater_than` on a date. */
const INSTANT_COMPARISONS: typeof DAY_COMPARISONS = {
  greater_than: (stored, instant) => stored.gt(instant),
  less_than: (stored, instant) => stored.lt(instant),
};

/**
 * Before or after a whole day, as `is` and `is_between` read a day:
 * "greater than" starts at the next day, "less than" ends before it.
 */
const DAY_COMPARISONS = {
  greater_than: (stored, dayStart) => {
    const nextDay = new Date(dayStart);
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    return stored.ge(nextDay);
  },
  less_than: (stored, dayStart) => stored.lt(dayStart),
} satisfies Record<
  string,
  (stored: ValueProxy<unknown>, dayStart: Date) => ValueProxyOrValue<boolean>
>;

/** A calendar day as the date picker sends it, without a time. */
const CALENDAR_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The `date` data type. It accepts a `Date` or an ISO text (`2026-01-31`,
 * `2026-01-31T10:00:00Z`) and stores a `Date`.
 *
 * It filters with `is` (the default), `less_than`, `greater_than`,
 * `is_between`, `is_empty` and `is_not_empty`. `is` and `is_between` compare
 * whole UTC days, and so do the other two for a value without a time: a date is
 * greater than `2026-01-31` from the next day on.
 *
 * @docsApi
 */
@RegisterDataType("date")
export class DateType extends DataType {
  constructor(public readonly options: DateTypeOptions = {}) {
    super(
      [
        DefaultDataCompareTypes.Is,
        DefaultDataCompareTypes.LessThan,
        DefaultDataCompareTypes.GreaterThan,
        DefaultDataCompareTypes.IsBetween,
        DefaultDataCompareTypes.IsEmpty,
        DefaultDataCompareTypes.IsNotEmpty,
      ],
      DefaultDataCompareTypes.Is,
      options,
    );
  }

  protected defaultInputComponent() {
    return FormComponents.DatePicker({
      range: this.options.range,
      multiple: this.options.multiple,
      minDate: this.options.minDate,
      maxDate: this.options.maxDate,
    });
  }

  // oxlint-disable-next-line eslint/max-params -- This override preserves the positional DataType.filter contract used by callers.
  override filter(
    context: RequestContext,
    proxy: ValueProxy<unknown>,
    key: string,
    value: FilterValue[0],
    mode: string,
    row: Parameters<DataType["filter"]>[5],
  ): ValueProxyOrValue<boolean> {
    const text = String(value);
    if (mode === "is" || mode === "is_not") {
      return this.sameDayFilter(proxy, text, mode === "is_not");
    }
    if (mode === "is_between") {
      return whenValueSet(proxy, this.dayRangeFilter(proxy, text));
    }
    const ordered = this.orderFilter(proxy, text, mode);
    if (ordered !== undefined) {
      return whenValueSet(proxy, ordered);
    }
    return super.filter(context, proxy, key, value, mode, row);
  }

  private instant(value: string): Date {
    const parsed = parseValue(value);
    if (!(parsed instanceof Date)) {
      throw new Error(`Date filter expects a date value. Got: ${value}`);
    }
    return parsed;
  }

  private orderFilter(
    stored: ValueProxy<unknown>,
    value: string,
    mode: string,
  ): ValueProxyOrValue<boolean> | undefined {
    const calendarDay = CALENDAR_DAY.test(value.trim());
    const comparisons = calendarDay ? DAY_COMPARISONS : INSTANT_COMPARISONS;
    const compare = ownEntry(comparisons, mode);
    if (!compare) {
      return undefined;
    }
    const instant = this.instant(value);
    return compare(stored, calendarDay ? this.startOfUtcDay(instant) : instant);
  }

  private startOfUtcDay(date: Date): Date {
    const result = new Date(date);
    result.setUTCHours(0, 0, 0, 0);
    return result;
  }

  private nextUtcDay(date: Date): Date {
    const result = this.startOfUtcDay(date);
    result.setUTCDate(result.getUTCDate() + 1);
    return result;
  }

  private sameDayFilter(
    proxy: ValueProxy<unknown>,
    value: string,
    negate: boolean,
  ): ValueProxyOrValue<boolean> {
    const parsed = parseValue(value);
    if (!(parsed instanceof Date)) {
      throw new Error(`Date filter expects a date value. Got: ${value}`);
    }
    const dayStart = this.startOfUtcDay(parsed);
    const dayEnd = this.nextUtcDay(parsed);

    const matchesDay = proxy.ge(dayStart).and(proxy.lt(dayEnd));

    return negate ? matchesDay.not() : matchesDay;
  }

  private dayRangeFilter(
    proxy: ValueProxy<unknown>,
    value: string,
  ): ValueProxyOrValue<boolean> {
    const [rawStart, rawEnd] = value
      .split(",")
      .map((v) => parseValue(v.trim()));

    if (!(rawStart instanceof Date) || !(rawEnd instanceof Date)) {
      throw new Error(
        `Date is_between filter expects two date values. Got: ${value}`,
      );
    }

    const rangeStart = this.startOfUtcDay(rawStart);
    const rangeEnd = this.nextUtcDay(rawEnd);

    return proxy.ge(rangeStart).and(proxy.lt(rangeEnd));
  }

  override filterComponents() {
    const datepicker = FormComponents.DatePicker({
      range: this.options.range,
      multiple: this.options.multiple,
      minDate: this.options.minDate,
      maxDate: this.options.maxDate,
    });

    return {
      default: datepicker,
      is_between: FormComponents.DatePickerRange({
        minDate: this.options.minDate,
        maxDate: this.options.maxDate,
      }),
    };
  }

  getValidation() {
    if (this.options.range) {
      return z
        .union([
          z.tuple([this.singleDateValidation(), this.singleDateValidation()]),
          z.object({
            start: this.singleDateValidation(),
            end: this.singleDateValidation(),
          }),
        ])
        .transform((range) =>
          Array.isArray(range) ? { start: range[0], end: range[1] } : range,
        )
        .refine((range) => range.start <= range.end, {
          message: "The range must end on or after its start",
          path: ["end"],
        });
    }

    if (this.options.multiple) {
      return z.array(this.singleDateValidation());
    }

    return this.singleDateValidation();
  }

  private singleDateValidation(): z.ZodType<Date, string | Date> {
    let singleDateSchema: z.ZodType<Date, string | Date> = z
      .union([
        z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d{3})?Z?)?$/)
          .refine(isExistingDate),
        z.date(),
      ])
      .transform((val) => {
        return isString(val) ? new Date(val) : val;
      });

    if (this.options.minDate) {
      const minDate = new Date(this.options.minDate);
      singleDateSchema = singleDateSchema.refine((date) => date >= minDate, {
        message: `Date must be after ${minDate.toISOString()}`,
      });
    }

    if (this.options.maxDate) {
      const maxDate = new Date(this.options.maxDate);
      singleDateSchema = singleDateSchema.refine((date) => date <= maxDate, {
        message: `Date must be before ${maxDate.toISOString()}`,
      });
    }

    return singleDateSchema;
  }
}
