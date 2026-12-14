/**
 * How an amount of money is stored, and so how the DMS reads it.
 *
 * - `minor`, the default wherever the DMS reads an amount: a whole number of
 *   the currency's minor unit, its decimals given by the ISO 4217 code. 1234
 *   is €12.34, ¥1,234 or 1.234 KWD. Sums and comparisons stay exact.
 * - `major`: a decimal number of the currency's main unit (12.34), kept for
 *   projects that stored their amounts that way before minor units became
 *   the rule.
 */
export const MONEY_UNITS = ["minor", "major"] as const;

/** See {@link MONEY_UNITS}. */
export type MoneyUnit = (typeof MONEY_UNITS)[number];
