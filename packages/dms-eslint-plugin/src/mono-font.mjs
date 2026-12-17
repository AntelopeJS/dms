/**
 * @typedef {import("./debt.mjs").Debt} Debt
 * @typedef {import("./subjects.mjs").ClassParts} ClassParts
 */

const MONO_CLASS =
  /^font-(?:mono|\((?:family-name:)?--font-mono\)|\[(?:family-name:)?var\(--font-mono\)\])$/;
const MESSAGE =
  "font-mono is the code font: put code in <code>, <pre>, <kbd> or <samp>; use font-label for labels, IDs, counts and metadata, font-data for values and amounts.";

/**
 * @param {ClassParts} parts
 * @returns {Debt | undefined} The debt of a class that sets the code font, with `font-label` as its fix and `font-data` as its suggestion.
 */
export function monoFontClassDebt({ prefix, negative, utility, suffix }) {
  if (negative || !MONO_CLASS.test(utility)) return undefined;
  return {
    rule: "no-mono-outside-code",
    message: MESSAGE,
    replacement: `${prefix}font-label${suffix}`,
    suggestion: `${prefix}font-data${suffix}`,
  };
}
