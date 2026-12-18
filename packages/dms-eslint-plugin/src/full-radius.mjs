import { kebabProperty } from "./properties.mjs";
import { measureRadius } from "./scales.mjs";
import { IMPORTANT, declarationSubject } from "./subjects.mjs";
import { splitTopLevel } from "./values.mjs";

/**
 * @typedef {import("./debt.mjs").Debt} Debt
 * @typedef {import("./subjects.mjs").ClassParts} ClassParts
 */

const FULL_CLASS = /^rounded(?:-(s|e|t|r|b|l|ss|se|ee|es|tl|tr|br|bl))?-full$/;
const RADIUS_PROPERTY =
  /^border-(?:(?:top|bottom)-(?:left|right)|(?:start|end)-(?:start|end))-radius$|^border-radius$/;
const AVATARS =
  "rounded-full is for avatars; any other shape takes the pill radius of the design";

/**
 * @param {string} text One component of a `border-radius` value.
 * @returns {boolean} Whether `text` is a full radius: 9999 px and up, `calc(infinity * 1px)`, or 50% and up.
 */
export function isFullRadius(text) {
  const measured = measureRadius(text, "rounded");
  return "fix" in measured && measured.fix.name === "full";
}

/**
 * @param {string} token
 * @param {ClassParts} parts
 * @returns {Debt | undefined} The debt of a `rounded-full` class, with the pill class as its fix.
 */
export function fullRadiusClassDebt(
  token,
  { prefix, negative, utility, suffix },
) {
  if (negative) return undefined;
  const match = FULL_CLASS.exec(utility);
  if (!match) return undefined;
  const replacement = `${prefix}rounded${match[1] ? `-${match[1]}` : ""}-pill${suffix}`;
  return {
    rule: "no-full-radius",
    message: `Use ${replacement} instead of '${token}': ${AVATARS}.`,
    replacement,
  };
}

/**
 * @param {string} property
 * @param {string} value
 * @returns {Debt[]} The debt of each full radius in a radius declaration, each placed on its own component, with `var(--radius-pill)` as its fix.
 */
export function fullRadiusDeclarationDebts(property, value) {
  if (!RADIUS_PROPERTY.test(kebabProperty(property))) return [];
  const subject = declarationSubject(property, value);
  const fix = {
    root: "rounded",
    name: "full",
    detail: "",
    modifier: "",
    negative: false,
  };
  return splitTopLevel(value.replace(IMPORTANT, ""), " ").flatMap(
    ({ text, index }) =>
      isFullRadius(text)
        ? [
            {
              rule: "no-full-radius",
              message: subject.replace([{ text, fix }], AVATARS),
              within: { offset: index, length: text.length },
              replacement: subject.fix(fix),
            },
          ]
        : [],
  );
}
