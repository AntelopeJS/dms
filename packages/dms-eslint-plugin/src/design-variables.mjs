import { readFileSync } from "node:fs";

/**
 * @param {unknown} value
 * @returns {value is string} Whether `value` is a string.
 */
function isString(value) {
  return typeof value === "string";
}

/**
 * @param {unknown} value
 * @returns {value is string[]} Whether `value` is a list of strings.
 */
function isNames(value) {
  return Array.isArray(value) && value.every(isString);
}

/** @type {unknown} */
const shipped = JSON.parse(
  readFileSync(new URL("./design-variables.json", import.meta.url), "utf8"),
);

if (!isNames(shipped))
  throw new Error("design-variables.json must be a list of variable names");

/**
 * The CSS variables of the compiled DMS default design, of Tailwind's theme
 * and of Nuxt UI, and the prefixes `--tw-` and `--reka-` of Tailwind's and
 * Reka UI's run-time variables, read from `design-variables.json`.
 * A trailing `*` matches a prefix. Rewrite the file with
 * `pnpm --dir packages/dms/frontend-vue run design-variables`.
 *
 * @type {readonly string[]}
 */
export const DESIGN_VARIABLES = shipped;

/** @type {unknown} */
const shippedImages = JSON.parse(
  readFileSync(
    new URL("./design-image-variables.json", import.meta.url),
    "utf8",
  ),
);

if (!isNames(shippedImages))
  throw new Error(
    "design-image-variables.json must be a list of variable names",
  );

/**
 * The variables of `DESIGN_VARIABLES` a design system sets to an image: a
 * gradient or a `url()`, or another image variable, under any choice of the
 * DMS default design, read from `design-image-variables.json`. Rewrite the
 * file with `pnpm --dir packages/dms/frontend-vue run design-variables`.
 *
 * @type {readonly string[]}
 */
export const DESIGN_IMAGE_VARIABLES = shippedImages;
