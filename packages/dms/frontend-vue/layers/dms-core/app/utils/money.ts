import { isNumber, isString } from "./type-check";

/**
 * How an amount is stored: whole minor units (cents) or the main unit as a
 * decimal number. Keep in sync with `MoneyUnit` from
 * `@antelopejs/interface-dms/base/types/money`.
 */
export type MoneyUnit = "minor" | "major";

/** What an amount that names no unit is stored in. */
export const DEFAULT_MONEY_UNIT: MoneyUnit = "minor";

const FALLBACK_DECIMALS = 2;
const CURRENCY_CODE = /^[a-z]{3}$/i;

const decimalsByCurrency = new Map<string, number>();

/**
 * The unit an amount is stored in: `"major"` when `unit` says so, else the
 * default, minor.
 */
export function moneyUnitOf(unit: string | undefined): MoneyUnit {
  return unit === "major" ? "major" : DEFAULT_MONEY_UNIT;
}

/**
 * The currency an amount is written in: `currency` when it is an ISO 4217
 * code, `fallback` otherwise (a missing or malformed code never turns the
 * amount into a bare number).
 */
export function currencyCodeOf(
  currency: string | undefined,
  fallback: string,
): string {
  return isString(currency) && CURRENCY_CODE.test(currency)
    ? currency.toUpperCase()
    : fallback;
}

function intlDecimals(code: string): number {
  try {
    return (
      new Intl.NumberFormat("en", {
        style: "currency",
        currency: code,
      }).resolvedOptions().maximumFractionDigits ?? FALLBACK_DECIMALS
    );
  } catch {
    return FALLBACK_DECIMALS;
  }
}

/**
 * The decimals of a currency's main unit, from its ISO 4217 code (EUR 2,
 * JPY 0, KWD 3). A code Intl does not know counts 2.
 */
export function currencyDecimals(currency: string | undefined): number {
  const code = currencyCodeOf(currency, "");
  if (!code) return FALLBACK_DECIMALS;
  const known = decimalsByCurrency.get(code);
  if (known !== undefined) return known;
  const decimals = intlDecimals(code);
  decimalsByCurrency.set(code, decimals);
  return decimals;
}

/**
 * `value` times ten to the `places`, by moving the decimal point of its
 * written form: `12.34` becomes `1234` where `12.34 * 100` is
 * `1233.9999999999998`. A value that is not a finite number is returned as is.
 */
function shiftDecimalPoint(value: number, places: number): number {
  if (!isNumber(value) || !Number.isFinite(value) || places === 0) return value;
  const [mantissa = "", exponent = "0"] = String(value).split(/e/i);
  return Number(`${mantissa}e${Number(exponent) + places}`);
}

/**
 * An amount in minor units as an amount in the main unit of a currency of
 * `decimals` decimals (`1234` with `2` is `12.34`).
 */
export function minorToMajor(minor: number, decimals: number): number {
  return shiftDecimalPoint(minor, -decimals);
}

/**
 * An amount in the main unit of a currency of `decimals` decimals as minor
 * units (`12.34` with `2` is `1234`). An amount with more decimals than the
 * currency allows is not rounded: `12.345` with `2` is `1234.5`, a value no
 * integer check lets through.
 */
export function majorToMinor(major: number, decimals: number): number {
  return shiftDecimalPoint(major, decimals);
}

/**
 * An amount stored in `unit` as an amount in the main unit of `currency`.
 */
export function amountInMajorUnit(
  value: number,
  unit: MoneyUnit | undefined,
  currency: string | undefined,
): number {
  return moneyUnitOf(unit) === "minor"
    ? minorToMajor(value, currencyDecimals(currency))
    : value;
}
