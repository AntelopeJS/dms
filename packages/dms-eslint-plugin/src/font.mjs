import { measure, splitTopLevel } from "./values.mjs";

/**
 * @typedef {{ property: "font-weight" | "font-size" | "line-height", text: string, index: number }} Longhand
 * A value a `font` shorthand writes for one longhand, with its offset in the
 * shorthand.
 */

/** What may come before the size: a style, a variant, a weight or a stretch. */
const BEFORE_SIZE =
  /^(?:normal|italic|oblique|-?\d*\.?\d+deg|small-caps|bold|bolder|lighter|\d*\.?\d+|(?:ultra-|extra-|semi-)?(?:condensed|expanded))$/i;
const WEIGHT = /^(?:bold|bolder|lighter|\d*\.?\d+)$/i;
const SIZE_KEYWORD =
  /^(?:xx-small|x-small|small|medium|large|x-large|xx-large|xxx-large|smaller|larger)$/i;
const SIZE_FUNCTION = /^(?:calc|clamp|min|max|var)\(/i;

/**
 * @param {string} text
 * @returns {boolean} Whether `text` can be the size of a `font` shorthand.
 */
function isSize(text) {
  const length = measure(text);
  return (
    (length !== undefined && length.unit !== "") ||
    SIZE_KEYWORD.test(text) ||
    SIZE_FUNCTION.test(text)
  );
}

/**
 * @param {{ text: string, index: number }[]} parts The parts of the shorthand.
 * @param {number} at The part that holds the size.
 * @param {{ text: string, index: number } | undefined} slashed What follows a slash inside that part.
 * @returns {{ text: string, index: number } | undefined} The line height after the size, written `13px/1.3`, `13px / 1.3`, `13px /1.3` or `13px/ 1.3`.
 */
function lineHeightAfter(parts, at, slashed) {
  const sizePart = parts[at];
  const next = parts[at + 1];
  if (slashed?.text && sizePart)
    return { text: slashed.text, index: sizePart.index + slashed.index };
  if (slashed) return next;
  if (next?.text === "/") return parts[at + 2];
  if (next?.text.startsWith("/"))
    return { text: next.text.slice(1), index: next.index + 1 };
  return undefined;
}

/**
 * @param {string} value A `font` shorthand, such as `italic 600 13px/1.3 Inter, sans-serif`.
 * @returns {Longhand[]} The weight, the size and the line height it writes, in order; none for a system font such as `caption`, or a value that does not parse.
 */
export function fontLonghands(value) {
  const parts = splitTopLevel(value, " ");
  const at = parts.findIndex(({ text }) => !BEFORE_SIZE.test(text));
  const sizePart = parts[at];
  if (!sizePart) return [];
  const [size, slashed] = splitTopLevel(sizePart.text, "/");
  if (!size || !isSize(size.text)) return [];
  /** @type {Longhand[]} */
  const longhands = parts
    .slice(0, at)
    .filter(({ text }) => WEIGHT.test(text))
    .map(({ text, index }) => ({ property: "font-weight", text, index }));
  longhands.push({
    property: "font-size",
    text: size.text,
    index: sizePart.index,
  });
  const lineHeight = lineHeightAfter(parts, at, slashed);
  if (lineHeight)
    longhands.push({
      property: "line-height",
      text: lineHeight.text,
      index: lineHeight.index,
    });
  return longhands;
}
