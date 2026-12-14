import { isNumber } from "#dms-core/app/utils/type-check";

export const TOO_MANY_DECIMALS_MESSAGE = "$dms.field_errors.too_many_decimals";

/**
 * The error of an amount in minor units that is not a whole number: what a
 * field holds when the amount typed had more decimals than its currency
 * allows (12.345 euros is 1234.5 cents). `undefined` for a whole number, an
 * empty field or a value that is not a number.
 */
export function moneyAmountError(
  minor: Parameters<typeof isNumber>[0],
): string | undefined {
  if (!isNumber(minor) || !Number.isFinite(minor)) return undefined;
  return Number.isInteger(minor) ? undefined : TOO_MANY_DECIMALS_MESSAGE;
}
