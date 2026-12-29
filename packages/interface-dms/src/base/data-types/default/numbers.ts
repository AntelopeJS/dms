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
import { refuseFilterValue, whenValueSet } from "../internal/compare-types";
import { type FilterArguments, filterText } from "../internal/text-filter";
import { ownEntry } from "../../../internal/own-entry";
import { isExistingDate } from "../../internal/calendar-time";
import { DefaultDataCompareTypes } from "../compare-types";
import {
  NumberTypeOptions,
  StringTypeOptions,
  DateTypeOptions,
} from "./options";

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

  override filter(...args: FilterArguments): ValueProxyOrValue<boolean> {
    return filterText(this, args);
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

/** The first and the last date a filter compares: the ends of a range, else one date twice. */
interface StoredDates {
  first: ValueProxy<Date>;
  last: ValueProxy<Date>;
}

type DateCondition = (stored: StoredDates) => ValueProxy<boolean>;

/** Before or after an instant: `less_than` / `greater_than` on a date. */
const INSTANT_COMPARISONS: typeof DAY_COMPARISONS = {
  greater_than: ({ first }, instant) => first.gt(instant),
  less_than: ({ last }, instant) => last.lt(instant),
};

/**
 * Before or after a whole day, as `is` and `is_between` read a day:
 * "greater than" starts at the next day, "less than" ends before it.
 */
const DAY_COMPARISONS = {
  greater_than: ({ first }, dayStart) => {
    const nextDay = new Date(dayStart);
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    return first.ge(nextDay);
  },
  less_than: ({ last }, dayStart) => last.lt(dayStart),
} satisfies Record<
  string,
  (stored: StoredDates, dayStart: Date) => ValueProxy<boolean>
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
 * With `range`, `is` takes the two days the range starts and ends on
 * (`2026-01-10,2026-01-20`), `less_than` and `greater_than` keep the ranges
 * wholly before or after the date, and `is_between` those wholly inside. With
 * `multiple`, a list passes when one of its dates does, and `is` takes one day
 * or several.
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
    const picker = FormComponents.DatePicker({
      range: this.options.range,
      multiple: this.options.multiple,
      minDate: this.options.minDate,
      maxDate: this.options.maxDate,
    });
    if (!this.options.dayOnly) return picker;
    return { ...picker, options: { ...picker.options, dayOnly: true } };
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
    const condition = this.condition(String(value), mode);
    if (!condition) return super.filter(context, proxy, key, value, mode, row);
    const matches = this.matchStored(proxy, condition);
    if (mode === "is") return matches;
    if (mode === "is_not") return matches.not();
    return whenValueSet(proxy, matches);
  }

  private condition(text: string, mode: string): DateCondition | undefined {
    if (mode === "is" || mode === "is_not") return this.sameDays(text);
    if (mode === "is_between") return this.withinDays(text);
    return this.ordered(text, mode);
  }

  private matchStored(
    proxy: ValueProxy<unknown>,
    condition: DateCondition,
  ): ValueProxy<boolean> {
    if (this.options.range) {
      const range = proxy.cast<{ start: Date; end: Date }>();
      return condition({ first: range.key("start"), last: range.key("end") });
    }
    if (this.options.multiple) {
      return proxy
        .cast<Date[]>()
        .default([])
        .filter((date) => condition({ first: date, last: date }))
        .count()
        .gt(0);
    }
    const date = proxy.cast<Date>();
    return condition({ first: date, last: date });
  }

  private instant(value: string): Date {
    const parsed = parseValue(value);
    if (!(parsed instanceof Date)) {
      refuseFilterValue(value);
    }
    return parsed;
  }

  private daysOf(value: string): Date[] {
    return value.split(",").map((day) => {
      const parsed = parseValue(day.trim());
      if (!(parsed instanceof Date)) refuseFilterValue(value);
      return parsed;
    });
  }

  private ordered(value: string, mode: string): DateCondition | undefined {
    const calendarDay = CALENDAR_DAY.test(value.trim());
    const comparisons = calendarDay ? DAY_COMPARISONS : INSTANT_COMPARISONS;
    const compare = ownEntry(comparisons, mode);
    if (!compare) {
      return undefined;
    }
    const instant = this.instant(value);
    const bound = calendarDay ? this.startOfUtcDay(instant) : instant;
    return (stored) => compare(stored, bound);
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

  private isOnDay(date: ValueProxy<Date>, day: Date): ValueProxy<boolean> {
    return date.ge(this.startOfUtcDay(day)).and(date.lt(this.nextUtcDay(day)));
  }

  private sameDays(value: string): DateCondition {
    const days = this.daysOf(value);
    const [start, end = start, ...others] = days;
    const { range, multiple } = this.options;
    if (!start || !end || (range && others.length > 0)) {
      refuseFilterValue(value);
    }
    if (range) {
      return ({ first, last }) =>
        this.isOnDay(first, start).and(this.isOnDay(last, end));
    }
    if (!multiple && days.length > 1) refuseFilterValue(value);
    return ({ first }) =>
      days
        .map((day) => this.isOnDay(first, day))
        .reduce((any, onDay) => any.or(onDay));
  }

  private withinDays(value: string): DateCondition {
    const [start, end] = this.daysOf(value);
    if (!start || !end) refuseFilterValue(value);
    return ({ first, last }) =>
      first.ge(this.startOfUtcDay(start)).and(last.lt(this.nextUtcDay(end)));
  }

  override filterComponents() {
    const datepicker = FormComponents.DatePicker({
      range: this.options.range,
      multiple: this.options.multiple,
      minDate: this.options.minDate,
      maxDate: this.options.maxDate,
    });

    const holdsSeveral = this.options.range || this.options.multiple;
    const day = FormComponents.DatePicker({
      minDate: this.options.minDate,
      maxDate: this.options.maxDate,
    });

    return {
      default: datepicker,
      ...(holdsSeveral && { less_than: day, greater_than: day }),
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
