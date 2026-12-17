import { stepOf } from "./subjects.mjs";
import { either } from "./values.mjs";

/**
 * @typedef {import("./subjects.mjs").Subject} Subject
 */

const Z_STEPS = ["0", "10", "20", "30", "40", "50"];

/**
 * @param {Subject} subject
 * @param {string} value The arbitrary value written in the brackets of `z-[...]`.
 * @returns {string | undefined} The message naming the steps of Tailwind's layer scale that replace `value`; `undefined` for a variable.
 */
export function layerMessage(subject, value) {
  if (value.includes("var(--")) return undefined;
  const steps = Z_STEPS.map((name) => subject.fix(stepOf("z", name)));
  return `'${subject.quoted}' is off the layer scale: use ${either(steps)}.`;
}
