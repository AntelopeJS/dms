import { utilityOfRoot } from "./properties.mjs";
import { either, splitTopLevel } from "./values.mjs";
import { HALO_STEPS } from "./vocabulary.mjs";

/**
 * @typedef {import("./scales.mjs").Fix} Fix
 * @typedef {{ prefix: string, negative: boolean, utility: string, suffix: string }} ClassParts
 * @typedef {{ text: string, fix: Fix }} Replacement
 * @typedef {object} Subject
 * How a message names what it quotes and the step it offers: a class token
 * names classes, a CSS declaration names variables.
 * @property {string} quoted What the message quotes.
 * @property {(fix: Fix) => string} fix The class or the CSS value that writes `fix`.
 * @property {(root: string, name: string) => string} step A step in a list of choices.
 * @property {(className: string) => string} shadowStep A shadow class of the vocabulary.
 * @property {(value: string) => string[]} components The values of a shorthand, each measured alone.
 * @property {(found: string) => string} colour What a hard-colour message quotes of `found`.
 * @property {(replacements: Replacement[], reason: string) => string} replace The message that replaces each `text` with its fix.
 * @property {(width: string, inset: boolean, reference: string | undefined) => string} halo The fix of a halo.
 * @property {(advice: string) => string} haloReason Why a halo takes that fix.
 * @property {(name: string) => string} haloStep The fix of a halo of 3 px or more, by the name of its step in `HALO_STEPS`.
 * @property {(name: string) => string} haloStepReason Why a halo takes that step.
 */

const SHADOW_TOKEN = /^(?:inset-|drop-|text-)?shadow-\((--[\w-]+)\)$/;
export const IMPORTANT = /\s*!important\s*$/i;

/**
 * @param {Fix} fix
 * @returns {string} The CSS value that writes `fix`.
 */
function cssOf({ root, name, negative }) {
  const sign = negative ? "-" : "";
  const theme = utilityOfRoot(root)?.theme ?? root;
  if (name === "0" || (theme === "radius" && name === "none")) return "0";
  if (name === "px") return `${sign}1px`;
  if (theme === "radius" && name === "full") return "calc(infinity * 1px)";
  if (theme === "leading" && name === "none") return "1";
  if (/^\d+(?:\.\d+)?$/.test(name))
    return `calc(var(--spacing) * ${sign}${name})`;
  if (name.startsWith("(")) return `var(${name.slice(1, -1)})`;
  return `var(--${theme}-${name})`;
}

/**
 * @param {string} root
 * @param {string} name
 * @returns {Fix} The fix of a step with no value and no modifier.
 */
export function stepOf(root, name) {
  return { root, name, detail: "", modifier: "", negative: false };
}

/**
 * @param {string} detail
 * @returns {string} `detail` in parentheses after a space, or nothing.
 */
function paren(detail) {
  return detail ? ` (${detail})` : "";
}

/**
 * @param {ClassParts} parts
 * @param {Fix} fix
 * @returns {string} The class that writes `fix`, in the variants of `parts`.
 */
export function classOf(parts, fix) {
  const sign = parts.negative !== fix.negative ? "-" : "";
  const modifier = fix.modifier ? `/${fix.modifier}` : "";
  return `${parts.prefix}${sign}${fix.root}-${fix.name}${modifier}${parts.suffix}`;
}

/**
 * @param {string} token
 * @param {ClassParts} parts
 * @returns {Subject} The subject of a Tailwind class.
 */
export function classSubject(token, parts) {
  return {
    quoted: token,
    fix: (fix) => classOf(parts, fix),
    step: (root, name) => `${root}-${name}`,
    shadowStep: (className) => className,
    components: (value) => [value],
    colour: () => token,
    replace: ([{ fix }], reason) =>
      `Use ${classOf(parts, fix)}${paren(fix.detail)} instead of '${token}': ${reason}.`,
    halo: (width, inset, reference) => {
      const ring = inset ? "inset-ring" : "ring";
      const tint = reference
        ? ` ${classOf(parts, stepOf(ring, `(${reference})`))}`
        : "";
      return `${classOf(parts, stepOf(ring, width))}${tint}`;
    },
    haloReason: (advice) =>
      `a halo is a ring${advice}, or shadow-halo for a status halo`,
    haloStep: (name) =>
      classOf(parts, stepOf("shadow", name.slice("shadow-".length))),
    haloStepReason: (name) =>
      `a halo is the ${name} step, drawn in the current colour: set the text colour to the halo's colour`,
  };
}

/**
 * @param {string} property
 * @param {string} value
 * @returns {Subject} The subject of a CSS declaration.
 */
export function declarationSubject(property, value) {
  const quoted = `${property}: ${value}`;
  return {
    quoted,
    fix: cssOf,
    step: (root, name) => cssOf(stepOf(root, name)),
    shadowStep: (className) => {
      const token = SHADOW_TOKEN.exec(className);
      return token ? `var(${token[1]})` : `var(--${className})`;
    },
    components: (text) => splitTopLevel(text, " ").map((part) => part.text),
    colour: (found) => found,
    replace: (replacements, reason) => {
      const [only] = replacements;
      if (
        replacements.length === 1 &&
        only.text === value.replace(IMPORTANT, "").trim()
      )
        return `Use ${cssOf(only.fix)}${paren(only.fix.detail)} instead of '${quoted}': ${reason}.`;
      return `Use ${either([...new Set(replacements.map(({ text, fix }) => `${cssOf(fix)} for ${text}`))], "and")} in '${quoted}': ${reason}.`;
    },
    halo: () => `var(--${HALO_STEPS[0].name})`,
    haloReason: () => haloTokenReason(HALO_STEPS[0].name),
    haloStep: (name) => `var(--${name})`,
    haloStepReason: haloTokenReason,
  };
}

/**
 * @param {string} name The name of a halo step, such as `shadow-halo-sm`.
 * @returns {string} Why a declaration's halo takes the token of that step.
 */
function haloTokenReason(name) {
  return `a halo is the --${name} token, drawn in the current colour: set color to the halo's colour`;
}
