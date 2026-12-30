import { readFileSync } from "node:fs";
import { isString } from "./exemptions.mjs";

/**
 * @param {unknown} value
 * @returns {value is string[]} Whether `value` is a list of strings.
 */
export function isNames(value) {
  return Array.isArray(value) && value.every(isString);
}

/**
 * @param {string} filename
 * @returns {readonly string[]} The variable names listed in `filename` beside this module.
 */
function loadNames(filename) {
  /** @type {unknown} */
  const shipped = JSON.parse(
    readFileSync(new URL(`./${filename}`, import.meta.url), "utf8"),
  );
  if (!isNames(shipped))
    throw new Error(`${filename} must be a list of variable names`);
  return shipped;
}

/**
 * The CSS variables of the compiled DMS default design, of Tailwind's theme
 * and of Nuxt UI, and the prefixes `--tw-` and `--reka-` of Tailwind's and
 * Reka UI's run-time variables, read from `design-variables.json`.
 * A trailing `*` matches a prefix. Rewrite the file with
 * `pnpm --dir packages/dms/frontend-vue run design-variables`.
 *
 * @type {readonly string[]}
 */
export const DESIGN_VARIABLES = loadNames("design-variables.json");

/**
 * The variables of `DESIGN_VARIABLES` a design system sets to an image: a
 * gradient or a `url()`, or another image variable, under any choice of the
 * DMS default design, read from `design-image-variables.json`. Rewrite the
 * file with `pnpm --dir packages/dms/frontend-vue run design-variables`.
 *
 * @type {readonly string[]}
 */
export const DESIGN_IMAGE_VARIABLES = loadNames("design-image-variables.json");
