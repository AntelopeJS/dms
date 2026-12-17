import { utilityOfRoot } from "./properties.mjs";
import {
  decimal,
  either,
  isZeroLength,
  measure,
  pixels,
  splitTopLevel,
} from "./values.mjs";
import {
  FULL_RADIUS,
  HALO_STEPS,
  LEADING_STEPS,
  RADIUS_STEPS_BY_USE,
  SPACING_UNIT_PX,
  TEXT_STEPS_BY_USE,
  TRACKING_STEPS,
  WEIGHT_STEPS_BY_USE,
} from "./vocabulary.mjs";

/**
 * @typedef {import("./scales.mjs").Fix} Fix
 * @typedef {{ prefix: string, negative: boolean, utility: string, suffix: string }} ClassParts
 * @typedef {{ text: string, fix: Fix }} Replacement
 * @typedef {object} Subject
 * How a message names what it quotes and the step it offers: a class token
 * names classes, a CSS declaration names variables.
 * @property {string} quoted What the message quotes.
 * @property {boolean} email Whether the subject is a declaration of an e-mail, which writes a step as its concrete value.
 * @property {boolean} declaration Whether the subject is a CSS declaration, not a class.
 * @property {(fix: Fix) => string} fix The class or the CSS value that writes `fix`.
 * @property {(fix: Fix, text: string) => boolean} writes Whether `text` already writes `fix`.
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
 * @type {Readonly<Record<string, readonly [steps: readonly import("./vocabulary.mjs").Step[], prefix: string, unit: string]>>}
 */
const STEPS_OF_THEME = {
  text: [TEXT_STEPS_BY_USE, "text-", "px"],
  "font-weight": [WEIGHT_STEPS_BY_USE, "font-", ""],
  leading: [LEADING_STEPS, "leading-", ""],
  tracking: [TRACKING_STEPS, "tracking-", "em"],
  radius: [RADIUS_STEPS_BY_USE, "", "px"],
};
const NUMBERED = /^\d+(?:\.\d+)?$/;

/**
 * @param {Fix} fix
 * @returns {string} The CSS value that writes `fix`.
 */
function cssOf({ root, name, negative }) {
  const sign = negative ? "-" : "";
  const theme = utilityOfRoot(root)?.theme ?? root;
  if (name === "0" || (theme === "radius" && name === "none")) return "0";
  if (name === "px") return `${sign}1px`;
  if (theme === "radius" && name === "full") return "var(--radius-pill)";
  if (theme === "leading" && name === "none") return "1";
  if (/^\d+(?:\.\d+)?$/.test(name))
    return `calc(var(--spacing) * ${sign}${name})`;
  if (name.startsWith("(")) return `var(${name.slice(1, -1)})`;
  return `var(--${theme}-${name})`;
}

/**
 * @param {Fix} fix
 * @returns {string | undefined} The value of the step in px, a number or em, which a mail client reads: a spacing step is a multiple of 4 px, and the other steps are the vocabulary's. `undefined` for a step the vocabulary does not hold.
 */
export function concreteOf({ root, name, negative }) {
  const sign = negative ? "-" : "";
  const theme = utilityOfRoot(root)?.theme ?? root;
  if (name === "0" || (theme === "radius" && name === "none")) return "0";
  if (name === "px") return `${sign}1px`;
  if (NUMBERED.test(name))
    return `${sign}${decimal(Number(name) * SPACING_UNIT_PX)}px`;
  if (theme === "radius" && name === "full") return `${FULL_RADIUS}px`;
  const [steps, prefix, unit] = STEPS_OF_THEME[theme] ?? [[], "", ""];
  const value = steps.find(([step]) => step === `${prefix}${name}`)?.[1];
  if (value === undefined) return undefined;
  return `${unit === "px" ? decimal(value) : value}${unit}`;
}

/**
 * @param {Fix} fix
 * @returns {string | undefined} The name of the design step `fix` is, such as `text-sm`, or `undefined` for a spacing multiple.
 */
function stepNameOf({ root, name }) {
  const theme = utilityOfRoot(root)?.theme ?? root;
  return name === "px" || name === "0" || NUMBERED.test(name)
    ? undefined
    : `${theme}-${name}`;
}

/**
 * @param {string} written The value of a step.
 * @param {string} text
 * @returns {boolean} Whether `text` has the value `written`: the same px to two decimals, the same number or em, or a zero for a zero.
 */
function sameValue(written, text) {
  if (isZeroLength(written) && isZeroLength(text)) return true;
  const size = pixels(written);
  const other = pixels(text);
  if (size !== undefined || other !== undefined)
    return (
      size !== undefined &&
      other !== undefined &&
      decimal(size) === decimal(other)
    );
  const length = measure(written);
  const found = measure(text);
  return (
    length !== undefined &&
    found !== undefined &&
    length.unit === found.unit &&
    Math.abs(length.number - found.number) < 1e-9
  );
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
  return `${parts.prefix}${sign}${fix.root}-${stepName(fix.root, fix.name)}${modifier}${parts.suffix}`;
}

/**
 * @param {string} root
 * @param {string} name
 * @returns {string} The name of a step in a class: the full radius is the pill.
 */
function stepName(root, name) {
  return name === "full" && utilityOfRoot(root)?.theme === "radius"
    ? "pill"
    : name;
}

/**
 * @param {string} token
 * @param {ClassParts} parts
 * @returns {Subject} The subject of a Tailwind class.
 */
export function classSubject(token, parts) {
  return {
    quoted: token,
    email: false,
    declaration: false,
    fix: (fix) => classOf(parts, fix),
    writes: (fix, text) => classOf(parts, fix) === text,
    step: (root, name) => `${root}-${stepName(root, name)}`,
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
 * @typedef {{ write: (fix: Fix) => string, name: (fix: Fix) => string }} Writer How a declaration writes a fix, and what follows the value when it replaces the whole of the declaration's value.
 */

/**
 * @param {string} quoted
 * @param {string} value The value of the declaration.
 * @param {Replacement[]} replacements
 * @param {string} reason
 * @param {Writer} writer
 * @returns {string} The message that replaces each `text` of a declaration with its fix.
 */
function declarationReplace(quoted, value, replacements, reason, writer) {
  const [only] = replacements;
  if (
    replacements.length === 1 &&
    only.text === value.replace(IMPORTANT, "").trim()
  )
    return `Use ${writer.write(only.fix)}${writer.name(only.fix)} instead of '${quoted}': ${reason}.`;
  return `Use ${either([...new Set(replacements.map(({ text, fix }) => `${writer.write(fix)} for ${text}`))], "and")} in '${quoted}': ${reason}.`;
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
    email: false,
    declaration: true,
    fix: cssOf,
    writes: (fix, text) => {
      const written = cssOf(fix);
      return written === text || (isZeroLength(written) && isZeroLength(text));
    },
    step: (root, name) => cssOf(stepOf(root, name)),
    shadowStep: (className) => {
      const token = SHADOW_TOKEN.exec(className);
      return token ? `var(${token[1]})` : `var(--${className})`;
    },
    components: (text) => splitTopLevel(text, " ").map((part) => part.text),
    colour: (found) => found,
    replace: (replacements, reason) =>
      declarationReplace(quoted, value, replacements, reason, {
        write: cssOf,
        name: ({ detail }) => paren(detail),
      }),
    halo: () => `var(--${HALO_STEPS[0].name})`,
    haloReason: () => haloTokenReason(HALO_STEPS[0].name),
    haloStep: (name) => `var(--${name})`,
    haloStepReason: haloTokenReason,
  };
}

/**
 * @param {Fix} fix
 * @returns {string} The concrete value of `fix`, or its step name when the vocabulary holds none.
 */
function emailValueOf(fix) {
  return concreteOf(fix) ?? `${fix.root}-${fix.name}`;
}

/**
 * @param {string} property
 * @param {string} value
 * @returns {Subject} The subject of a CSS declaration in an e-mail, which writes each step as its px, number or em, because a mail client drops the variable.
 */
export function emailSubject(property, value) {
  const subject = declarationSubject(property, value);
  /**
   * @param {Fix} fix
   * @returns {string} The step's name in parentheses after a space, or nothing.
   */
  const named = (fix) => paren(stepNameOf(fix) ?? "");
  return {
    ...subject,
    email: true,
    fix: emailValueOf,
    writes: (fix, text) => sameValue(emailValueOf(fix), text),
    step: (root, name) => emailValueOf(stepOf(root, name)),
    replace: (replacements, reason) =>
      declarationReplace(subject.quoted, value, replacements, reason, {
        write: emailValueOf,
        name: named,
      }),
  };
}

/**
 * @param {string} name The name of a halo step, such as `shadow-halo-sm`.
 * @returns {string} Why a declaration's halo takes the token of that step.
 */
function haloTokenReason(name) {
  return `a halo is the --${name} token, drawn in the current colour: set color to the halo's colour`;
}
