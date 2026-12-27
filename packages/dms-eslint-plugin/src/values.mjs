import { NAMED_COLOURS, REM_PX } from "./vocabulary.mjs";

/**
 * @typedef {import("./vocabulary.mjs").Step} Step
 */

const LENGTH = /^(-?(?:\d+(?:\.\d*)?|\.\d+))(px|rem|em|%)?$/;
const CALC_OPERAND = /^(\d+(?:\.\d*)?|\.\d+)([a-z%]*)/i;
const HEX_COLOUR =
  /(?:^|[\s_,(:'"])(?<!\burl\(\s*['"]?)#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})(?![\da-z-])/i;
const COLOUR_FUNCTION =
  /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(\s*[-+.\d]/i;
const COLOUR_CALL = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\([^()]*\)?/i;
const SINGLE_COLOUR =
  /^(?:#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(.*\))$/i;
const WORD = /(?<![\w#.-])[a-z]+(?![\w(-])/gi;
const OPAQUE =
  /url\([^)]*\)|v-bind\(\s*[\w.$-]+\s*\)|"[^"]*"|'[^']*'|var\(\s*--[\w-]+/gi;
const VARIABLE_REFERENCE = /var\(\s*(--[\w-]+)/g;
const SHORTHAND_REFERENCE = /(?<=[\da-z]-)\(\s*(?:[a-z-]+:)?(--[\w-]+)\s*\)/g;
const NAMED = new Set(NAMED_COLOURS);

/**
 * @param {number} value
 * @returns {string} `value` with at most two decimals.
 */
export function decimal(value) {
  return String(Number(value.toFixed(2)));
}

/**
 * @param {readonly string[]} items
 * @param {string} [conjunction]
 * @returns {string} `a, b or c`.
 */
export function either(items, conjunction = "or") {
  return items.length < 2
    ? items.join("")
    : `${items.slice(0, -1).join(", ")} ${conjunction} ${items.at(-1)}`;
}

/**
 * @param {readonly Step[]} steps
 * @param {number} value
 * @returns {Step} The step closest to `value`, the first listed on a tie.
 */
export function nearest(steps, value) {
  let best = steps[0];
  for (const step of steps)
    if (Math.abs(step[1] - value) < Math.abs(best[1] - value) - 1e-9)
      best = step;
  return best;
}

/**
 * @typedef {{ number: number, length: boolean }} CalcTerm
 * A term of a `calc()`: a number, or a length in px.
 */

/**
 * @param {string} text
 * @returns {{ term: CalcTerm | undefined, end: number }} The term `text` starts with, or `undefined`, and where it ends.
 */
function calcSum(text) {
  let index = 0;

  const skip = () => {
    while (/\s/.test(text[index] ?? "")) index++;
  };

  /**
   * @param {string} char
   * @returns {boolean} Whether the next character is `char`, which is then consumed.
   */
  const take = (char) => {
    skip();
    if (text[index] !== char) return false;
    index++;
    return true;
  };

  /** @returns {CalcTerm | undefined} The parenthesised sum or the `calc()` at `index`, or the number or length there. */
  const primary = () => {
    skip();
    if (text[index] === "(" || /^calc\(/i.test(text.slice(index, index + 5))) {
      index = text[index] === "(" ? index + 1 : index + 5;
      const inner = sum();
      return inner && take(")") ? inner : undefined;
    }
    const match = CALC_OPERAND.exec(text.slice(index));
    if (!match) return undefined;
    index += match[0].length;
    const unit = match[2].toLowerCase();
    if (unit !== "" && unit !== "px" && unit !== "rem") return undefined;
    return {
      number: Number(match[1]) * (unit === "rem" ? REM_PX : 1),
      length: unit !== "",
    };
  };

  /** @returns {CalcTerm | undefined} The operand at `index`, with its unary signs. */
  const unary = () => {
    if (take("-")) {
      const operand = unary();
      return operand && { ...operand, number: -operand.number };
    }
    return take("+") ? unary() : primary();
  };

  /** @returns {CalcTerm | undefined} The product at `index`: `*` needs a number on one side, `/` a non-zero number on the right. */
  const product = () => {
    let left = unary();
    for (;;) {
      const times = take("*");
      if (!times && !take("/")) return left;
      const right = unary();
      if (!left || !right) return undefined;
      if (times) {
        if (left.length && right.length) return undefined;
        left = {
          number: left.number * right.number,
          length: left.length || right.length,
        };
      } else {
        if (right.length || right.number === 0) return undefined;
        left = { number: left.number / right.number, length: left.length };
      }
    }
  };

  /** @returns {CalcTerm | undefined} The sum at `index`: `+` and `-` need the same kind on both sides. */
  const sum = () => {
    let left = product();
    for (;;) {
      const plus = take("+");
      if (!plus && !take("-")) return left;
      const right = product();
      if (!left || !right || left.length !== right.length) return undefined;
      left = {
        number: plus ? left.number + right.number : left.number - right.number,
        length: left.length,
      };
    }
  };

  const term = sum();
  return { term, end: index };
}

/**
 * @param {string} value
 * @returns {{ number: number, unit: string } | undefined} What a `calc()` of numbers, px lengths and rem lengths folds to: a number, or a length in px. Any other unit, a variable, a mismatched type or a division by zero leaves it unmeasured.
 */
function foldCalc(value) {
  const body = /^calc\(/i.test(value) ? value.slice(5) : undefined;
  if (body === undefined) return undefined;
  const { term, end } = calcSum(body);
  if (!term || body.slice(end).trim() !== ")") return undefined;
  const number = Number(term.number.toFixed(6));
  return Number.isFinite(number)
    ? { number, unit: term.length ? "px" : "" }
    : undefined;
}

/**
 * @param {string} value
 * @returns {{ number: number, unit: string } | undefined} The number and unit of a single CSS length or number, or of a `calc()` of absolute lengths that folds to one.
 */
export function measure(value) {
  const text = value.trim();
  const match = LENGTH.exec(text);
  return match
    ? { number: Number(match[1]), unit: match[2] ?? "" }
    : foldCalc(text);
}

/**
 * @param {string} value
 * @returns {boolean} Whether `value` is a zero length or number, which every scale holds.
 */
export function isZeroLength(value) {
  return measure(value)?.number === 0;
}

/**
 * @param {string} value
 * @returns {number | undefined} `value` in px when it is an absolute length.
 */
export function pixels(value) {
  const length = measure(value);
  if (length?.unit === "px") return length.number;
  if (length?.unit === "rem") return length.number * REM_PX;
  return undefined;
}

/**
 * @param {string} value
 * @param {string} separator One character.
 * @returns {{ text: string, index: number }[]} The parts of `value` between the `separator`s that stand outside parentheses, brackets and quotes, each with its offset.
 */
export function splitTopLevel(value, separator) {
  const parts = [];
  let depth = 0;
  let quote = "";
  let start = 0;
  for (let index = 0; index < value.length; index++) {
    const char = value[index];
    if (quote) {
      if (char === "\\") index++;
      else if (char === quote) quote = "";
    } else if (char === '"' || char === "'") quote = char;
    else if (char === "(" || char === "[") depth++;
    else if (char === ")" || char === "]") depth--;
    else if (
      depth === 0 &&
      (separator === " " ? /\s/.test(char) : char === separator)
    ) {
      if (index > start || separator !== " ")
        parts.push({ text: value.slice(start, index), index: start });
      start = index + 1;
    }
  }
  if (value.length > start || separator !== " ")
    parts.push({ text: value.slice(start), index: start });
  return parts;
}

/**
 * @param {string} value
 * @returns {boolean} Whether every comma-separated layer of `value` is a `var(--…)` reference.
 */
export function isTokenReference(value) {
  return splitTopLevel(value, ",").every(({ text }) =>
    /^var\(--[\w-]+(?:,.*)?\)$/.test(text.replace(/_/g, " ").trim()),
  );
}

/**
 * @param {string} value
 * @returns {boolean} Whether `value` writes a colour as a hex or a colour function.
 */
export function hasColourLiteral(value) {
  return HEX_COLOUR.test(value) || COLOUR_FUNCTION.test(value);
}

/**
 * @param {string} value
 * @returns {string | undefined} The first colour keyword `value` names, outside strings, `url()`, the name `v-bind()` takes and variable names.
 */
export function namedColourIn(value) {
  const words = value.replace(OPAQUE, (match) => " ".repeat(match.length));
  for (const [word] of words.matchAll(WORD))
    if (NAMED.has(word.toLowerCase())) return word;
  return undefined;
}

/**
 * @param {string} value
 * @returns {boolean} Whether `value` is one hex colour, one colour function or one colour keyword.
 */
export function isSingleColour(value) {
  return SINGLE_COLOUR.test(value) || NAMED.has(value.trim().toLowerCase());
}

/**
 * @param {string} value
 * @returns {{ text: string, index: number }[]} Every hex colour and colour function `value` writes, as written, with its offset, in the order of the text.
 */
export function colourLiteralsIn(value) {
  const hexes = [...value.matchAll(new RegExp(HEX_COLOUR, "gi"))].map(
    (match) => {
      const lead = /^[\s_,(:'"]/.test(match[0]) ? 1 : 0;
      return { text: match[0].slice(lead), index: match.index + lead };
    },
  );
  const calls = [...value.matchAll(new RegExp(COLOUR_FUNCTION, "gi"))].map(
    (match) => {
      const call = COLOUR_CALL.exec(value.slice(match.index));
      return { text: call?.[0] ?? match[0], index: match.index };
    },
  );
  return [...hexes, ...calls].sort((a, b) => a.index - b.index);
}

/**
 * @param {string} value
 * @returns {string} The first colour literal in `value`, as written.
 */
export function colourLiteralIn(value) {
  return (HEX_COLOUR.exec(value)?.[0] ?? COLOUR_CALL.exec(value)?.[0] ?? "")
    .replace(/^[\s_,(:'"]/, "")
    .trim();
}

/**
 * @param {string} text
 * @returns {{ name: string, index: number }[]} Each CSS variable `text` reads, with the offset of its name: `var(--x)` and the class shorthand `bg-(--x)`, whose parenthesis follows a utility root.
 */
export function variableReferences(text) {
  /** @type {Map<number, string>} */
  const found = new Map();
  for (const pattern of [VARIABLE_REFERENCE, SHORTHAND_REFERENCE])
    for (const match of text.matchAll(pattern))
      found.set(match.index + match[0].indexOf(match[1]), match[1]);
  return [...found]
    .map(([index, name]) => ({ name, index }))
    .sort((a, b) => a.index - b.index);
}
