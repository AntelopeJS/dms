const REFERENCE_LOCALE = "en";
const FALLBACK_DECIMALS = 2;

/** The decimals of a currency's minor unit, from its ISO 4217 code: EUR 2, JPY 0, KWD 3. */
export function currencyDecimals(currency: string): number {
  return (
    new Intl.NumberFormat(REFERENCE_LOCALE, {
      style: "currency",
      currency,
    }).resolvedOptions().maximumFractionDigits ?? FALLBACK_DECIMALS
  );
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
