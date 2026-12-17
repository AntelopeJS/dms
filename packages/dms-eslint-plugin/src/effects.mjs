import { DESIGN_VARIABLES } from "./design-variables.mjs";
import { either } from "./values.mjs";

/**
 * @typedef {import("./debt.mjs").Debt} Debt
 * @typedef {import("./subjects.mjs").ClassParts} ClassParts
 */

const BLUR_CLASS = /^backdrop-blur(?:-(.*))?$/s;
const GRADIENT_IMAGE =
  /^(?:bg-(?:linear|radial|conic)(?:-.*)?|bg-gradient-to-.+|bg-\[[^\]]*gradient\(.*)$/s;
const GRADIENT_STOP = /^(?:from|via|to)-.+$/s;
const THEMED_BLUR =
  /^(?:\((?:length:)?(--dms-[\w-]+)\)|\[var\((--dms-[\w-]+)\)\])$/;
const THEMED_FILTER =
  /^(?:blur\(var\((--dms-[\w-]+)\)\)|var\((--dms-[\w-]+)\))$/;
const BLUR_PROPERTY = /^\[(?:-webkit-)?backdrop-filter:(.*)\]$/s;
const IMAGE_PROPERTY = /^\[background(?:-image)?:(.*gradient\(.*)\]$/s;
const BLURS = DESIGN_VARIABLES.filter((name) => name.startsWith("--dms-blur-"));
const IMAGES = DESIGN_VARIABLES.filter((name) =>
  /^--dms-[\w-]+-image$/.test(name),
);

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
    message: `'${token}' ${what}: a gradient comes from a themed image, bg-(image:--dms-<purpose>-image), which the design system sets: ${either(IMAGES)}. Add a purpose to the design system when none fits.`,
  };
}

/**
 * @param {string} token
 * @param {ClassParts} parts
 * @returns {Debt | undefined} The debt of a class that blurs the backdrop or draws a gradient without a themed variable: `backdrop-blur`, `backdrop-blur-<step>` and `backdrop-blur-[...]`; `bg-linear-*`, `bg-radial*`, `bg-conic*`, `bg-gradient-to-*`, `bg-[...gradient(...)]`, `from-*`, `via-*` and `to-*`; the arbitrary properties `[backdrop-filter:blur(...)]` and `[background:...gradient(...)]`. `backdrop-blur-(--dms-*)` and `bg-(image:--dms-*)` pass.
 */
export function effectClassDebt(token, { utility }) {
  const blur = BLUR_CLASS.exec(utility);
  if (blur)
    return THEMED_BLUR.test(blur[1] ?? "") ? undefined : blurDebt(token);
  if (GRADIENT_IMAGE.test(utility))
    return gradientDebt(token, "draws a gradient");
  if (GRADIENT_STOP.test(utility))
    return gradientDebt(token, "sets a gradient stop");
  const property = BLUR_PROPERTY.exec(utility);
  if (
    property &&
    /\bblur\(/.test(property[1]) &&
    !THEMED_FILTER.test(property[1].trim())
  )
    return blurDebt(token);
  if (IMAGE_PROPERTY.test(utility))
    return gradientDebt(token, "draws a gradient");
  return undefined;
}
