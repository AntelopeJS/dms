import { kebabProperty } from "./properties.mjs";
import { IMPORTANT, declarationSubject } from "./subjects.mjs";
import { measure, pixels, splitTopLevel } from "./values.mjs";

/**
 * @typedef {import("./debt.mjs").Debt} Debt
 * @typedef {import("./subjects.mjs").ClassParts} ClassParts
 * @typedef {{ px: number | undefined }} Width A literal border width, in px when it is one.
 */

const BORDER_CLASS = /^border(?:-([xytrblse]))?(?:-(.+))?$/;
const DIVIDE_CLASS = /^divide-([xy])(?:-(.+))?$/;
const COUNT = /^\d+$/;
const HINT = /^([a-z-]+):(.*)$/s;
const KEYWORD = /^(?:thin|medium|thick)$/i;
const SIDES =
  "top|right|bottom|left|inline|block|inline-start|inline-end|block-start|block-end";
const WIDTH_PROPERTY = new RegExp(`^border(?:-(?:${SIDES}))?-width$`);
const SHORTHAND_PROPERTY = new RegExp(`^border(?:-(?:${SIDES}))?$`);
const REASON =
  "border widths come from --border-width-thin and --border-width-thick";
const STEPS = new Map([
  [1, "thin"],
  [2, "thick"],
]);

/**
 * @param {string} rest What follows the root of a border or divide class.
 * @returns {Width | undefined} The width the class writes, or `undefined` when it writes no literal width: a colour, a style, a variable, a zero or a modifier.
 */
function classWidth(rest) {
  if (COUNT.test(rest))
    return Number(rest) === 0 ? undefined : { px: Number(rest) };
  if (!rest.startsWith("[") || !rest.endsWith("]")) return undefined;
  const hinted = HINT.exec(rest.slice(1, -1));
  if (hinted && hinted[1] !== "length") return undefined;
  const value = (hinted ? hinted[2] : rest.slice(1, -1)).replace(/_/g, " ");
  if (value.includes("var(")) return undefined;
  if (KEYWORD.test(value)) return { px: undefined };
  const length = measure(value);
  if (!length || length.unit === "" || length.number === 0) return undefined;
  return { px: pixels(value) };
}

/**
 * @param {string} token
 * @param {ClassParts} parts
 * @returns {Debt | undefined} The debt of a class that writes a literal border width, with the class of the width token as its fix when the width is 1 or 2 px.
 */
export function borderWidthClassDebt(
  token,
  { prefix, negative, utility, suffix },
) {
  if (negative) return undefined;
  const border = BORDER_CLASS.exec(utility);
  const divide = border ? null : DIVIDE_CLASS.exec(utility);
  const match = border ?? divide;
  if (!match) return undefined;
  const root = border
    ? `border${match[1] ? `-${match[1]}` : ""}`
    : `divide-${match[1]}`;
  const width = match[2] === undefined ? { px: 1 } : classWidth(match[2]);
  if (!width) return undefined;
  const step = width.px === undefined ? undefined : STEPS.get(width.px);
  if (!step)
    return {
      rule: "no-raw-border-width",
      message: `'${token}' is a raw border width: use ${root}-thin, ${root}-thick, or a calc on var(--border-width-thin).`,
    };
  const replacement = `${prefix}${root}-${step}${suffix}`;
  return {
    rule: "no-raw-border-width",
    message: `Use ${replacement} instead of '${token}': ${REASON}.`,
    replacement,
  };
}

/**
 * @param {string} property
 * @param {string} value
 * @returns {Debt[]} The debt of each literal width in the declaration, a border width or the length part of a border shorthand, each placed on its own value, with `var(--border-width-thin)` or `var(--border-width-thick)` as its fix for 1 and 2 px.
 */
export function borderWidthDeclarationDebts(property, value) {
  const name = kebabProperty(property);
  if (!WIDTH_PROPERTY.test(name) && !SHORTHAND_PROPERTY.test(name)) return [];
  const subject = declarationSubject(property, value);
  const written = value.replace(IMPORTANT, "");
  return splitTopLevel(written, " ").flatMap(({ text, index }) => {
    const within = { offset: index, length: text.length };
    if (KEYWORD.test(text)) return [rawWidth(subject.quoted, within)];
    const length = measure(text);
    if (!length || length.unit === "" || length.number === 0) return [];
    const step = STEPS.get(pixels(text) ?? Number.NaN);
    if (!step) return [rawWidth(subject.quoted, within)];
    const fix = {
      root: "border-width",
      name: step,
      detail: "",
      modifier: "",
      negative: false,
    };
    return [
      {
        rule: "no-raw-border-width",
        message: subject.replace([{ text, fix }], REASON),
        within,
        replacement: subject.fix(fix),
      },
    ];
  });
}

/**
 * @param {string} quoted
 * @param {{ offset: number, length: number }} within
 * @returns {Debt} The debt of a width no token writes.
 */
function rawWidth(quoted, within) {
  return {
    rule: "no-raw-border-width",
    message: `'${quoted}' is a raw border width: use var(--border-width-thin), var(--border-width-thick), or a calc on var(--border-width-thin).`,
    within,
  };
}
