import { isNumber } from "../../../../dms-core/app/utils/type-check";
import { readableNumberFormat } from "#dms-core/app/utils/formatter";
import type {
  InputNumberAdjustment,
  InputNumberAdjustmentReason,
} from "../../types/input-number";

/** The bounds a number field keeps its value within. */
export interface NumberFieldBounds {
  min?: number;
  max?: number;
}

/**
 * The decimals a number field writes at most: past what a number holds, so
 * the field never rounds its value. Left out, `Intl` keeps three.
 */
export const FRACTION_DIGITS_KEPT_AS_TYPED = 20;

const SEPARATOR_SAMPLE = 11111.1;
const WHITESPACE = /\s/g;
const NOT_NUMERIC = /[^\d.+-]/g;

function separatorsOf(locale: string) {
  const parts = readableNumberFormat(locale).formatToParts(SEPARATOR_SAMPLE);
  return {
    group: parts.find((part) => part.type === "group")?.value,
    decimal: parts.find((part) => part.type === "decimal")?.value ?? ".",
  };
}

/**
 * A number as typed in a field written in `locale` ("1,020", "1 020,5"),
 * its digits grouped by any space (the narrow one the field draws in French,
 * the no-break one the cells write, a typed one): `null` when nothing is
 * typed or it does not read as a number.
 */
export function parseTypedNumber(text: string, locale: string): number | null {
  const { group, decimal } = separatorsOf(locale);
  let digits = text.replace(WHITESPACE, "");
  if (group && group.trim()) digits = digits.split(group).join("");
  digits = digits.split(decimal).join(".").replace(NOT_NUMERIC, "");
  if (!digits) return null;
  const value = Number(digits);
  return Number.isFinite(value) ? value : null;
}

function reasonOf(
  typed: number,
  bounds: NumberFieldBounds,
): InputNumberAdjustmentReason {
  if (bounds.max !== undefined && typed > bounds.max) return "max";
  if (bounds.min !== undefined && typed < bounds.min) return "min";
  return "step";
}

/**
 * How a number field changed what was typed into the value it keeps: kept
 * within its bounds, or put on its steps. `null` when it keeps what was typed.
 */
export function numberAdjustment(
  typed: number | null,
  value: number | null | undefined,
  bounds: NumberFieldBounds,
): InputNumberAdjustment | null {
  if (typed === null || !isNumber(value) || value === typed) return null;
  return { typed, value, reason: reasonOf(typed, bounds) };
}
