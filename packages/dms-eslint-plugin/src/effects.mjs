import {
  DESIGN_IMAGE_VARIABLES,
  DESIGN_VARIABLES,
} from "./design-variables.mjs";
import { either } from "./values.mjs";

/**
 * @typedef {import("./debt.mjs").Debt} Debt
 * @typedef {import("./subjects.mjs").ClassParts} ClassParts
 */

const BLUR_CLASS = /^backdrop-blur(?:-(.*))?$/s;
const FILTER_CLASS =
  /^backdrop-filter-(?:\[(.*)\]|\((?:[a-z-]+:)?(--[\w-]+)\))$/s;
const IMAGE_VARIABLE_CLASS =
  /^bg-(?:\(image:(--[\w-]+)\)|\[image:var\((--[\w-]+)\)\])$/s;
const THEMED_IMAGES = new Set(DESIGN_IMAGE_VARIABLES);
const GRADIENT_IMAGE =
  /^(?:bg-(?:linear|radial|conic)(?:-.*)?|bg-gradient-to-.+|bg-\[[^\]]*gradient\(.*)$/s;
const GRADIENT_STOP = /^(?:from|via|to)-.+$/s;
const CHECKERBOARD_HINT = /conic/;
const CHECKERBOARD_NOTE =
  " A transparency checkerboard is bg-(image:--dms-checkerboard-image) with bg-size-(--dms-checkerboard-size), or the dms-checkerboard class.";
const THEMED_BLUR =
  /^(?:\((?:length:)?(--dms-blur-[\w-]+)\)|\[var\((--dms-blur-[\w-]+)\)\])$/;
const THEMED_BLUR_ARGUMENT = /^var\(--dms-blur-[\w-]+\)$/;
const BLUR_PROPERTY = /^\[(?:-webkit-)?backdrop-filter:(.*)\]$/s;
const IMAGE_PROPERTY =
  /^\[(?:background(?:-image)?|border-image(?:-source)?|list-style-image):(.*gradient\(.*)\]$/s;
const BLURS = DESIGN_VARIABLES.filter((name) => name.startsWith("--dms-blur-"));
const IMAGES = DESIGN_IMAGE_VARIABLES;

/**
 * @param {string} token
 * @returns {Debt} The debt of a backdrop blur that is not a themed variable.
 */
function blurDebt(token) {
  return {
    rule: "no-raw-effect",
    message: `'${token}' blurs the backdrop with a value of its own: use backdrop-blur-(--dms-blur-<purpose>), which the design system sets: ${either(BLURS)}.`,
  };
}

/**
 * @param {string} token
 * @param {string} what
 * @returns {Debt} The debt of a gradient class or a gradient stop.
 */
function gradientDebt(token, what) {
  return {
    rule: "no-raw-effect",
    message: `'${token}' ${what}: a gradient comes from a themed image, bg-(image:--dms-<purpose>-image), which the design system sets: ${either(IMAGES)}. Add a purpose to the design system when none fits.${CHECKERBOARD_HINT.test(token) ? CHECKERBOARD_NOTE : ""}`,
  };
}

/**
 * @param {string} token
 * @param {ClassParts} parts
 * @returns {Debt | undefined} The debt of a class that blurs the backdrop or draws a gradient without a themed variable: `backdrop-blur`, `backdrop-blur-<step>` and `backdrop-blur-[...]`, and `backdrop-filter-[...blur(...)...]`; `bg-linear-*`, `bg-radial*`, `bg-conic*`, `bg-gradient-to-*`, `bg-[...gradient(...)]`, `from-*`, `via-*` and `to-*`; the arbitrary properties `[backdrop-filter:blur(...)]`, and `[background:...gradient(...)]` or `[border-image:...gradient(...)]`; `bg-(image:--x)` of a variable the design system sets to no image. `backdrop-blur-(--dms-blur-*)`, `backdrop-filter-(--dms-surface-backdrop)` and `bg-(image:--x)` of a variable it sets to an image pass.
 */
export function effectClassDebt(token, { utility }) {
  const blur = BLUR_CLASS.exec(utility);
  if (blur)
    return THEMED_BLUR.test(blur[1] ?? "") ? undefined : blurDebt(token);
  const filter = FILTER_CLASS.exec(utility);
  if (filter) {
    const [, value, variable] = filter;
    return variable !== undefined
      ? filterVariableDebt(token, variable)
      : filterDebt(token, value ?? "");
  }
  if (GRADIENT_IMAGE.test(utility))
    return gradientDebt(token, "draws a gradient");
  if (GRADIENT_STOP.test(utility))
    return gradientDebt(token, "sets a gradient stop");
  const image = IMAGE_VARIABLE_CLASS.exec(utility);
  if (image && !THEMED_IMAGES.has(image[1] ?? image[2] ?? ""))
    return gradientDebt(token, "reads a variable that is no themed image");
  const property = BLUR_PROPERTY.exec(utility);
  if (property) return filterDebt(token, property[1] ?? "");
  if (IMAGE_PROPERTY.test(utility))
    return gradientDebt(token, "draws a gradient");
  return undefined;
}

/**
 * @param {string} token
 * @param {string} variable The variable `backdrop-filter-(...)` reads.
 * @returns {Debt | undefined} The debt of a backdrop filter variable that is not the design system's whole filter.
 */
function filterVariableDebt(token, variable) {
  if (variable === "--dms-surface-backdrop") return undefined;
  if (variable.startsWith("--dms-blur-"))
    return {
      rule: "no-raw-effect",
      message: `'${token}' reads a blur length as a whole filter, which draws nothing: use backdrop-blur-(--dms-blur-<purpose>), or backdrop-filter-(--dms-surface-backdrop) for the surface's filter.`,
    };
  return blurDebt(token);
}

/**
 * @param {string} token
 * @param {string} value The value of a backdrop filter, as written in the class, where `_` stands for a space.
 * @returns {Debt | undefined} The debt of a backdrop filter that blurs with anything but a themed blur.
 */
function filterDebt(token, value) {
  const text = value.replaceAll("_", " ");
  for (const call of text.matchAll(/(?<![\w-])blur\(/g)) {
    const start = call.index + call[0].length;
    if (!THEMED_BLUR_ARGUMENT.test(argumentAt(text, start).trim()))
      return blurDebt(token);
  }
  return undefined;
}

/**
 * @param {string} text
 * @param {number} start The index just after an opening parenthesis.
 * @returns {string} The text up to the parenthesis that closes it, or to the end.
 */
function argumentAt(text, start) {
  let depth = 1;
  for (let index = start; index < text.length; index += 1) {
    if (text[index] === "(") depth += 1;
    else if (text[index] === ")" && --depth === 0)
      return text.slice(start, index);
  }
  return text.slice(start);
}
