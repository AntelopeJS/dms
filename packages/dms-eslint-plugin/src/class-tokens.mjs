/**
 * @typedef {import("./subjects.mjs").ClassParts} ClassParts
 */

/**
 * @param {string} token
 * @returns {ClassParts} The parts of `token`.
 */
export function partsOf(token) {
  let depth = 0;
  let cut = 0;
  for (let index = 0; index < token.length; index++) {
    const char = token[index];
    if (char === "[" || char === "(") depth++;
    else if (char === "]" || char === ")") depth--;
    else if (char === ":" && depth === 0) cut = index + 1;
  }
  const lead = token[cut] === "!" ? 1 : 0;
  const tail = token.endsWith("!") && token.length > cut + lead ? 1 : 0;
  const utility = token.slice(cut + lead, token.length - tail);
  return {
    prefix: token.slice(0, cut + lead),
    negative: utility.startsWith("-"),
    utility: utility.replace(/^-/, ""),
    suffix: tail ? "!" : "",
  };
}

/**
 * @param {string} utility
 * @param {number} open
 * @returns {number} The index of the `]` that closes the `[` at `open`, or -1.
 */
export function closingBracket(utility, open) {
  let depth = 0;
  for (let index = open; index < utility.length; index++) {
    if (utility[index] === "[") depth++;
    else if (utility[index] === "]" && --depth === 0) return index;
  }
  return -1;
}
