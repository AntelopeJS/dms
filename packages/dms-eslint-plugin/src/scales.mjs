import {
  FULL_RADIUS,
  LEADING_STEPS,
  RADIUS_STEPS_BY_USE,
  REM_PX,
  SMALLEST_TEXT,
  SPACING_UNIT_PX,
  TEXT_STEPS_BY_USE,
  TRACKING_STEPS,
  WEIGHT_STEPS_BY_USE,
} from "./vocabulary.mjs";
import { decimal, measure, nearest, pixels } from "./values.mjs";

/**
 * @typedef {object} Fix
 * A step of a scale in neutral form, which a class context writes as a class
 * and a CSS context as a variable.
 * @property {string} root The utility root, such as `text`, `rounded-t` or `px`.
 * @property {string} name The step, such as `md`, `1.75` or `px`.
 * @property {string} detail The value of the step, such as `13 px`, or an empty string.
 * @property {string} modifier A class modifier, such as the line height of `text-md/tight`, or an empty string.
 * @property {boolean} negative Whether the value is negative.
 * @typedef {{ fix: Fix } | { off: "smallest" | "scale" }} Measured
 */

/**
 * @param {string} root
 * @param {string} name
 * @param {string} detail
 * @returns {Fix} The fix with no modifier and a positive value.
 */
function fixOf(root, name, detail) {
  return { root, name, detail, modifier: "", negative: false };
}

const MATH = /^(?:calc|clamp|min|max)\(/;
const INFINITE_RADIUS = /^calc\(\s*infinity\s*\*\s*1px\s*\)$/i;
const RELATIVE_SIZE = new Set(["smaller", "larger"]);
const WEIGHT_KEYWORDS = new Map([["bold", 700]]);

/**
 * @param {string} value
 * @returns {boolean} Whether `value` is a length or a math function, so a text size.
 */
export function isTextSize(value) {
  return measure(value) !== undefined || MATH.test(value);
}

/**
 * @param {string} value
 * @returns {Fix | undefined} The line height step closest to `value`.
 */
function leadingFix(value) {
  const length = measure(value);
  if (!length) return undefined;
  if (length.unit === "" || length.unit === "em" || length.unit === "%") {
    const ratio = length.unit === "%" ? length.number / 100 : length.number;
    const [step, stepRatio] = nearest(LEADING_STEPS, ratio);
    return fixOf("leading", step.replace(/^leading-/, ""), String(stepRatio));
  }
  const size = pixels(value);
  if (size === undefined) return undefined;
  return fixOf(
    "leading",
    String(Math.round(size) / SPACING_UNIT_PX),
    `${Math.round(size)} px`,
  );
}

/**
 * @param {string} value
 * @param {string} [modifier] The class modifier, `13px/5` or `13px/[1.3]` giving `5` or `[1.3]`.
 * @returns {Measured | undefined} The text size step, or why there is none. A size in `em` or `%`, `smaller` and `larger` follow their box and pass.
 */
export function measureText(value, modifier = "") {
  const length = measure(value);
  if (length?.unit === "em" || length?.unit === "%") return undefined;
  if (RELATIVE_SIZE.has(value.toLowerCase())) return undefined;
  const size = pixels(value);
  if (size === undefined) return { off: "scale" };
  if (size < SMALLEST_TEXT) return { off: "smallest" };
  const [step, stepSize] = nearest(TEXT_STEPS_BY_USE, size);
  const leading = modifier.startsWith("[")
    ? leadingFix(modifier.slice(1, -1))?.name
    : modifier;
  return {
    fix: {
      root: "text",
      name: step.replace(/^text-/, ""),
      detail: `${decimal(stepSize)} px`,
      modifier: leading ?? "",
      negative: false,
    },
  };
}

/**
 * @param {string} value
 * @returns {Measured} The weight step closest to `value`.
 */
export function measureWeight(value) {
  const length = measure(value);
  const number =
    length?.unit === "" ? length.number : WEIGHT_KEYWORDS.get(value);
  if (number === undefined) return { off: "scale" };
  const [step, weight] = nearest(WEIGHT_STEPS_BY_USE, number);
  return { fix: fixOf("font", step.replace(/^font-/, ""), String(weight)) };
}

/**
 * @param {string} value
 * @returns {Measured} The line height step closest to `value`.
 */
export function measureLeading(value) {
  const fix = leadingFix(value);
  return fix ? { fix } : { off: "scale" };
}

/**
 * @param {string} value
 * @returns {Measured} The letter spacing step closest to `value`; only an `em` value has one.
 */
export function measureTracking(value) {
  const length = measure(value);
  if (length?.unit !== "em") return { off: "scale" };
  const [step, spacing] = nearest(TRACKING_STEPS, length.number);
  return {
    fix: fixOf("tracking", step.replace(/^tracking-/, ""), `${spacing}em`),
  };
}

/**
 * @param {string} value
 * @param {string} root The radius utility root, such as `rounded` or `rounded-t`.
 * @returns {Measured} The radius step of `value`.
 */
export function measureRadius(value, root) {
  const length = measure(value);
  const size = pixels(value);
  if (length?.number === 0) return { fix: fixOf(root, "none", "") };
  if (
    (length?.unit === "%" && length.number >= 50) ||
    (size ?? 0) >= FULL_RADIUS ||
    INFINITE_RADIUS.test(value)
  )
    return { fix: fixOf(root, "full", "") };
  if (size === undefined) return { off: "scale" };
  const [step, stepSize] = nearest(RADIUS_STEPS_BY_USE, size);
  return { fix: fixOf(root, step, `${decimal(stepSize)} px`) };
}

/**
 * @param {string} value One spacing value.
 * @param {string} root The spacing utility root, such as `p` or `gap-x`.
 * @returns {Fix | undefined} The spacing step of an absolute length, a multiple of a quarter step rounded to the nearest; `undefined` for `auto`, a relative length, a function and any other unit.
 */
export function spacingFix(value, root) {
  const length = measure(value);
  if (!length || length.unit === "em" || length.unit === "%") return undefined;
  const size = length.unit === "rem" ? length.number * REM_PX : length.number;
  if (length.unit === "" && size !== 0) return undefined;
  const quarters = Math.round(Math.abs(size));
  const name =
    quarters === 0
      ? "0"
      : quarters === 1
        ? "px"
        : String(quarters / SPACING_UNIT_PX);
  return {
    root,
    name,
    detail: quarters === 0 ? "" : `${quarters} px`,
    modifier: "",
    negative: size < 0 && quarters > 0,
  };
}
