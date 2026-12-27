const REFERENCE_LOCALE = "en";
const FALLBACK_DECIMALS = 2;

const decimalsByCurrency = new Map<string, number>();

/** The decimals of a currency's minor unit, from its ISO 4217 code: EUR 2, JPY 0, KWD 3. */
export function currencyDecimals(currency: string): number {
  const known = decimalsByCurrency.get(currency);
  if (known !== undefined) return known;
  const decimals =
    new Intl.NumberFormat(REFERENCE_LOCALE, {
      style: "currency",
      currency,
    }).resolvedOptions().maximumFractionDigits ?? FALLBACK_DECIMALS;
  decimalsByCurrency.set(currency, decimals);
  return decimals;
}

/** Why a text is no amount of a currency in minor units. */
export type DecimalAmountFault =
  | "not_a_decimal"
  | "too_many_decimals"
  | "out_of_range";

/** The refusal of {@link decimalAsMinorUnits}: the fault, and the decimals the currency has. */
export class DecimalAmountError extends RangeError {
  constructor(
    readonly fault: DecimalAmountFault,
    readonly decimals: number,
    message: string,
  ) {
    super(message);
    this.name = "DecimalAmountError";
  }
}

const DECIMAL_AMOUNT = /^(-?)(\d+)(?:\.(\d+))?$/;

/**
 * The whole number of minor units a plain decimal text stands for in the main
 * unit of a currency, the inverse of {@link minorUnitsAsDecimal}: `"12.34"` is
 * 1234 in EUR, `"1234"` in JPY and `"1.234"` in KWD. The digits are shifted in
 * the text, never by float arithmetic, and a text with more fraction digits
 * than the currency has decimals is refused, never rounded.
 *
 * @throws {DecimalAmountError} When `text` is no decimal, has more decimals
 * than `currency`, or is not a safe integer once shifted
 */
export function decimalAsMinorUnits(text: string, currency: string): number {
  const decimals = currencyDecimals(currency);
  const match = DECIMAL_AMOUNT.exec(text);
  if (!match) {
    throw new DecimalAmountError(
      "not_a_decimal",
      decimals,
      `${text} is no decimal amount`,
    );
  }
  const [, sign = "", whole = "", fraction = ""] = match;
  if (fraction.length > decimals) {
    throw new DecimalAmountError(
      "too_many_decimals",
      decimals,
      `${text} has more than ${decimals} decimals in ${currency}`,
    );
  }
  const minor = Number(`${sign}${whole}${fraction.padEnd(decimals, "0")}`);
  if (!Number.isSafeInteger(minor)) {
    throw new DecimalAmountError(
      "out_of_range",
      decimals,
      `${text} is no whole number of minor units`,
    );
  }
  return minor;
}

/**
 * The amount a whole number of minor units stands for, as a plain decimal
 * text in the main unit with exactly the currency's decimals: 1234 is
 * `"12.34"` in EUR, `"1234"` in JPY and `"1.234"` in KWD. The digits are
 * shifted in the text, never by float arithmetic.
 *
 * @throws When `minor` is not a safe integer
 */
export function minorUnitsAsDecimal(minor: number, currency: string): string {
  if (!Number.isSafeInteger(minor)) {
    throw new RangeError(`${minor} is no whole number of minor units`);
  }
  const decimals = currencyDecimals(currency);
  const sign = minor < 0 ? "-" : "";
  const digits = String(Math.abs(minor)).padStart(decimals + 1, "0");
  if (decimals === 0) return `${sign}${digits}`;
  return `${sign}${digits.slice(0, -decimals)}.${digits.slice(-decimals)}`;
}
