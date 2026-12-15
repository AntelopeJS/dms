import { stepOf } from "./subjects.mjs";
import { either, nearest, pixels } from "./values.mjs";

/**
 * @typedef {import("./subjects.mjs").Subject} Subject
 */

const Z_STEPS = ["0", "10", "20", "30", "40", "50"];

/** @type {readonly (readonly [name: string, size: number])[]} */
const BACKDROP_BLUR_STEPS = [
  ["xs", 4],
  ["sm", 8],
  ["md", 12],
  ["lg", 16],
  ["xl", 24],
  ["2xl", 40],
  ["3xl", 64],
];

/**
 * @param {Subject} subject
 * @param {string} root `z` or `backdrop-blur`.
 * @param {string} value The arbitrary value written in the brackets.
 * @returns {string | undefined} The message naming the step of Tailwind's layer or blur scale that replaces `value`; `undefined` for a variable.
 */
export function layerMessage(subject, root, value) {
  if (value.includes("var(--")) return undefined;
  if (root === "z") {
    const steps = Z_STEPS.map((name) => subject.fix(stepOf("z", name)));
    return `'${subject.quoted}' is off the layer scale: use ${either(steps)}.`;
  }
  const size = pixels(value);
  const [name] =
    size === undefined
      ? BACKDROP_BLUR_STEPS[1]
      : nearest(BACKDROP_BLUR_STEPS, size);
  return `Use ${subject.fix(stepOf("backdrop-blur", name))} instead of '${subject.quoted}': a backdrop blur comes from the blur steps.`;
}
