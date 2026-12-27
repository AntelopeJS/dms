import {
  scaleOfProperty,
  utilityOfProperty,
  utilityOfRoot,
} from "./properties.mjs";
import {
  IMPORTANT,
  classSubject,
  declarationSubject,
  emailSubject,
} from "./subjects.mjs";
import {
  isTextSize,
  measureLeading,
  measureRadius,
  measureText,
  measureTracking,
  measureWeight,
  spacingFix,
} from "./scales.mjs";
import {
  colourLiteralIn,
  either,
  hasColourLiteral,
  isSingleColour,
  isTokenReference,
  isZeroLength,
  measure,
  namedColourIn,
  splitTopLevel,
} from "./values.mjs";
import {
  borderWidthClassDebt,
  borderWidthDeclarationDebts,
} from "./border-width.mjs";
import { closingBracket, partsOf } from "./class-tokens.mjs";
import {
  COLOUR_ROOT,
  PALETTE_CLASS,
  colourDebt,
  literalColourDebt,
  paletteDebt,
} from "./colour-debt.mjs";
import {
  fullRadiusClassDebt,
  fullRadiusDeclarationDebts,
  isFullRadius,
} from "./full-radius.mjs";
import { monoFontClassDebt } from "./mono-font.mjs";
import { effectClassDebt } from "./effects.mjs";
import { layerMessage } from "./layers.mjs";
import { emailShadowMessage } from "./email.mjs";
import { fontLonghands } from "./font.mjs";
import { HALO_STEPS, SHADOW_STEPS } from "./vocabulary.mjs";

/**
 * @typedef {import("./properties.mjs").Scale} Scale
 * @typedef {import("./scales.mjs").Fix} Fix
 * @typedef {"no-raw-control" | "no-undo-class" | "no-hard-colour" | "no-off-scale-text" | "no-off-scale-typography" | "no-off-scale-radius" | "no-raw-shadow" | "no-off-scale-spacing" | "no-arbitrary-layer" | "no-raw-effect" | "no-unknown-variable" | "no-raw-border-width" | "no-full-radius" | "no-mono-outside-code" | "no-raw-nav-style" | "no-fixed-surface-shadow" | "no-fixed-card-frame"} DesignRule
 * @typedef {{ offset: number, length: number }} Within
 * @typedef {object} Debt
 * @property {DesignRule} rule
 * @property {string} message
 * @property {Within} [within] Where in the declaration's value the debt sits, when it is a part of it.
 * @property {string} [replacement] The text that replaces what the debt covers: the class, or the part of the value `within` names.
 * @property {string} [suggestion] Another text the same place can take, offered beside `replacement`.
 * @typedef {import("./subjects.mjs").ClassParts} ClassParts
 * @typedef {import("./subjects.mjs").Replacement} Replacement
 * @typedef {import("./subjects.mjs").Subject} Subject
 * @typedef {(subject: Subject, root: string, value: string, modifier: string) => Debt | undefined} ScaleDebt
 */

const TEXT_STEPS = ["3xs", "2xs", "xs", "md", "sm", "base"];
const TEXT_SCALE = "(10 to 16 px)";
const TYPOGRAPHY_REASON =
  "weights, line heights and letter spacing come from the type scale";
const COLOUR_UTILITY = new RegExp(`^(?:${COLOUR_ROOT})$`);
const SHADOW_UTILITY = /^(?:inset-|drop-|text-)?shadow$/;
const TYPE_HINT = /^([a-z-]+):(.*)$/s;
const VAR_ONLY = /^var\((--[\w-]+)\)$/;
const HALO = /^(inset )?0 0 0 (\d+)px(?: (.+))?$/;
const NO_SHADOW = /^(?:inset )?0(?:px)? 0(?:px)? 0(?:px)? 0(?:px)?(?: .+)?$/;
const KEYWORDS = new Set([
  "currentcolor",
  "inherit",
  "initial",
  "none",
  "normal",
  "revert",
  "revert-layer",
  "transparent",
  "unset",
]);

/** @type {Map<string, Debt | undefined>} */
const classDebts = new Map();

/** @type {Map<string, Debt[]>} */
const declarationDebtCache = new Map();

/**
 * @param {DesignRule} rule
 * @param {string} message
 * @param {Within} [within] Where in the declaration's value the debt sits, when it is a part of it.
 * @returns {Debt} The debt.
 */
export function debt(rule, message, within) {
  return within ? { rule, message, within } : { rule, message };
}

/**
 * @param {string} value
 * @returns {boolean} Whether `value` reads a CSS variable.
 */
function readsVariable(value) {
  return value.includes("var(--");
}

/**
 * @param {Subject} subject
 * @param {string} _root
 * @param {string} value
 * @param {string} modifier
 * @returns {Debt | undefined} The text size debt of `value`.
 */
function textDebt(subject, _root, value, modifier) {
  if (readsVariable(value) || isZeroLength(value)) return undefined;
  const measured = measureText(value, modifier);
  if (!measured) return undefined;
  if (!("off" in measured) && subject.writes(measured.fix, value))
    return undefined;
  const addStep = `or add a step to the type scale in design/`;
  if ("off" in measured)
    return debt(
      "no-off-scale-text",
      measured.off === "smallest"
        ? `'${subject.quoted}' is under the smallest text step: use ${subject.step("text", "3xs")}${subject.email ? "" : " (10 px)"}, ${addStep}.`
        : `'${subject.quoted}' is off the type scale: use ${either(TEXT_STEPS.map((name) => subject.step("text", name)))} ${TEXT_SCALE}, ${addStep}.`,
    );
  return debt(
    "no-off-scale-text",
    subject.replace(
      [{ text: value, fix: measured.fix }],
      "text sizes come from the type scale",
    ),
  );
}

/** @type {Readonly<Record<"weight" | "leading" | "tracking", (subject: Subject) => string>>} */
const TYPOGRAPHY_ADVICE = {
  weight: (subject) =>
    `use ${either(["normal", "medium", "semibold"].map((name) => subject.step("font", name)))}${subject.email ? "" : " (400, 500 or 600)"}`,
  leading: (subject) =>
    `use ${either(["none", "tight", "snug", "normal", "relaxed"].map((name) => subject.step("leading", name)))} or a spacing step such as ${subject.step("leading", "5")}`,
  tracking: (subject) =>
    `use ${either(["tighter", "tight", "normal", "wide", "wider", "widest"].map((name) => subject.step("tracking", name)))}`,
};

/**
 * @param {"weight" | "leading" | "tracking"} scale
 * @param {(value: string) => import("./scales.mjs").Measured} measureValue
 * @returns {ScaleDebt} The debt of a weight, a line height or a letter spacing.
 */
function typographyDebt(scale, measureValue) {
  return (subject, _root, value) => {
    if (readsVariable(value) || (scale !== "weight" && isZeroLength(value)))
      return undefined;
    const measured = measureValue(value);
    if ("off" in measured)
      return debt(
        "no-off-scale-typography",
        `'${subject.quoted}' is off the type scale: ${TYPOGRAPHY_ADVICE[scale](subject)}.`,
      );
    if (subject.writes(measured.fix, value)) return undefined;
    return debt(
      "no-off-scale-typography",
      subject.replace([{ text: value, fix: measured.fix }], TYPOGRAPHY_REASON),
    );
  };
}

/**
 * @param {Subject} subject
 * @param {string} root
 * @param {string} value
 * @returns {Debt | undefined} The radius debt of `value`, one fix per component of a shorthand.
 */
function radiusDebt(subject, root, value) {
  /** @type {Replacement[]} */
  const replacements = [];
  let off = false;
  for (const text of subject.components(value)) {
    if (text === "/" || readsVariable(text) || KEYWORDS.has(text.toLowerCase()))
      continue;
    if (subject.declaration && !subject.email && isFullRadius(text)) continue;
    const measured = measureRadius(text, root);
    if ("off" in measured) off = true;
    else if (!subject.writes(measured.fix, text))
      replacements.push({ text, fix: measured.fix });
  }
  if (off)
    return debt(
      "no-off-scale-radius",
      `'${subject.quoted}' is off the radius scale: use ${either(["xs", "sm", "md", "lg", "xl", "full"].map((name) => subject.step(root, name)))}.`,
    );
  return replacements.length
    ? debt(
        "no-off-scale-radius",
        subject.replace(replacements, "radii come from the radius scale"),
      )
    : undefined;
}

/**
 * @param {Subject} subject
 * @param {string} root
 * @param {string} value
 * @returns {Debt | undefined} The spacing debt of `value`, one fix per component of a shorthand.
 */
function spacingDebt(subject, root, value) {
  /** @type {Replacement[]} */
  const replacements = [];
  for (const text of subject.components(value)) {
    const fix = spacingFix(text, root);
    if (fix && !subject.writes(fix, text)) replacements.push({ text, fix });
  }
  return replacements.length
    ? debt(
        "no-off-scale-spacing",
        subject.replace(
          replacements,
          subject.email
            ? "spacing comes from the spacing scale, a whole number of pixels"
            : "spacing comes from the spacing scale, a multiple of 0.25 times --spacing",
        ),
      )
    : undefined;
}

/**
 * @param {number} width A halo's width in pixels.
 * @returns {string} The name of the halo step nearest to `width`, the wider one on a tie.
 */
export function haloStepOf(width) {
  let nearest = HALO_STEPS[0];
  for (const step of HALO_STEPS)
    if (Math.abs(step.width - width) <= Math.abs(nearest.width - width))
      nearest = step;
  return nearest.name;
}

/**
 * @param {Subject} subject
 * @param {string} root
 * @param {string} value
 * @returns {Debt | undefined} The shadow debt of `value`.
 */
function shadowDebt(subject, root, value) {
  const layers = splitTopLevel(value, ",");
  if (
    isTokenReference(value) ||
    layers.every(({ text }) => NO_SHADOW.test(text.trim()))
  )
    return undefined;
  if (subject.email) {
    const message = emailShadowMessage(subject.quoted, root, value);
    return message ? debt("no-raw-shadow", message) : undefined;
  }
  const halo =
    root === "shadow" && layers.length === 1 ? HALO.exec(value) : null;
  if (!halo)
    return debt(
      "no-raw-shadow",
      `'${subject.quoted}' draws a raw shadow: use ${either((SHADOW_STEPS[root] ?? []).map(subject.shadowStep))}.`,
    );
  if (!halo[1] && Number(halo[2]) >= HALO_STEPS[0].width) {
    const step = haloStepOf(Number(halo[2]));
    return debt(
      "no-raw-shadow",
      `Use ${subject.haloStep(step)} instead of '${subject.quoted}': ${subject.haloStepReason(step)}.`,
    );
  }
  const colour = halo[3] ?? "";
  const reference = VAR_ONLY.exec(colour)?.[1];
  const advice =
    colour && !reference ? " coloured by a theme role or token" : "";
  return debt(
    "no-raw-shadow",
    `Use ${subject.halo(halo[2], Boolean(halo[1]), reference)} instead of '${subject.quoted}': ${subject.haloReason(advice)}.`,
  );
}

/** @type {Readonly<Record<Scale, ScaleDebt>>} */
const SCALE_DEBTS = {
  text: textDebt,
  weight: typographyDebt("weight", measureWeight),
  leading: typographyDebt("leading", measureLeading),
  tracking: typographyDebt("tracking", measureTracking),
  radius: radiusDebt,
  shadow: shadowDebt,
  spacing: spacingDebt,
  colour: colourDebt(true),
  literal: colourDebt(false),
  exempt: () => undefined,
};

/**
 * @param {Subject} subject
 * @param {string} property
 * @param {string} value
 * @returns {Debt | undefined} The debt of the declaration `property: value`.
 */
function propertyDebt(subject, property, value) {
  const text = value.replace(IMPORTANT, "").trim();
  if (!text || KEYWORDS.has(text.toLowerCase())) return undefined;
  const root = utilityOfProperty(property)?.root ?? "";
  return SCALE_DEBTS[scaleOfProperty(property)](subject, root, text, "");
}

/**
 * @param {string} raw
 * @returns {{ hint: string, value: string }} The hint, empty when there is none, and the value.
 */
function hinted(raw) {
  const match = TYPE_HINT.exec(raw);
  return match ? { hint: match[1], value: match[2] } : { hint: "", value: raw };
}

const LAYER_UTILITY = /^z$/;

/**
 * @param {Subject} subject
 * @param {string} value
 * @returns {Debt | undefined} The debt of an arbitrary `z-[N]`.
 */
function layerDebt(subject, value) {
  const message = layerMessage(subject, value);
  return message ? debt("no-arbitrary-layer", message) : undefined;
}

/**
 * @param {Subject} subject
 * @param {string} root
 * @param {string} raw
 * @param {string} modifier
 * @returns {Debt | undefined} The debt of a Tailwind arbitrary value such as `text-[13px]` or `z-[5]`.
 */
function arbitraryClassDebt(subject, root, raw, modifier) {
  if (!LAYER_UTILITY.test(root))
    return arbitraryDebt(subject, root, raw, modifier);
  const value = hinted(raw).value.replace(/_/g, " ");
  return KEYWORDS.has(value.toLowerCase())
    ? undefined
    : layerDebt(subject, value);
}

/**
 * @param {Subject} subject
 * @param {string} root
 * @param {string} raw
 * @param {string} modifier
 * @returns {Debt | undefined} The debt of a Tailwind arbitrary value such as `text-[13px]`.
 */
function arbitraryDebt(subject, root, raw, modifier) {
  const { hint, value: written } = hinted(raw);
  const value = written.replace(/_/g, " ");
  if (KEYWORDS.has(value.toLowerCase())) return undefined;
  const colourRoot = COLOUR_UTILITY.test(root);
  if (SHADOW_UTILITY.test(root)) {
    if (isTokenReference(value)) return undefined;
    if (hint !== "color" && !isSingleColour(value))
      return shadowDebt(subject, root, value);
  }
  const literal = hasColourLiteral(value);
  const named =
    colourRoot && !literal && hint !== "length"
      ? namedColourIn(value)
      : undefined;
  if (literal || named)
    return colourRoot
      ? literalColourDebt(subject, root, named ?? colourLiteralIn(value))
      : undefined;
  const utility = utilityOfRoot(root);
  if (readsVariable(value) || hint === "color" || !utility) return undefined;
  if (root === "text" && !isTextSize(value)) return undefined;
  if (root === "font" && !measure(value)) return undefined;
  return SCALE_DEBTS[utility.scale](subject, root, value, modifier);
}

/**
 * @param {string} token
 * @returns {Debt | undefined} The debt of one Tailwind class.
 */
function findClassDebt(token) {
  const parts = partsOf(token);
  const subject = classSubject(token, parts);
  const { utility } = parts;
  const raw =
    borderWidthClassDebt(token, parts) ??
    fullRadiusClassDebt(token, parts) ??
    monoFontClassDebt(parts) ??
    effectClassDebt(token, parts);
  if (raw) return raw;
  if (utility.startsWith("[") && utility.endsWith("]")) {
    const colon = utility.indexOf(":");
    return colon > 1
      ? propertyDebt(
          subject,
          utility.slice(1, colon),
          utility.slice(colon + 1, -1).replace(/_/g, " "),
        )
      : undefined;
  }
  const open = utility.indexOf("-[");
  if (open > 0) {
    const close = closingBracket(utility, open + 1);
    const rest = utility.slice(close + 1);
    if (close < 0 || (rest && !rest.startsWith("/"))) return undefined;
    return arbitraryClassDebt(
      subject,
      utility.slice(0, open),
      utility.slice(open + 2, close),
      rest.slice(1),
    );
  }
  const palette = PALETTE_CLASS.exec(utility);
  return palette ? paletteDebt(token, parts, palette) : undefined;
}

/**
 * @param {string} token
 * @returns {Debt | undefined} The debt, with a message that names the class to use.
 */
export function classDebt(token) {
  if (!classDebts.has(token)) classDebts.set(token, findClassDebt(token));
  return classDebts.get(token);
}

/**
 * @param {Subject} subject
 * @param {string} value A `font` shorthand.
 * @returns {Debt[]} The debts of the weight, the size and the line height it writes, each placed on its own value.
 */
function fontDebts(subject, value) {
  const written = value.replace(IMPORTANT, "");
  const lead = written.length - written.trimStart().length;
  return fontLonghands(written.trim()).flatMap(({ property, text, index }) => {
    const found = propertyDebt(subject, property, text);
    if (!found) return [];
    const within = found.within ?? { offset: 0, length: text.length };
    return [
      { ...found, within: { ...within, offset: lead + index + within.offset } },
    ];
  });
}

/**
 * @param {string} property
 * @param {string} value
 * @param {boolean} email
 * @returns {Debt[]} The debts of the declaration.
 */
function findDeclarationDebts(property, value, email) {
  const subject = email
    ? emailSubject(property, value)
    : declarationSubject(property, value);
  if (property.toLowerCase() === "font") return fontDebts(subject, value);
  const found = propertyDebt(subject, property, value);
  return [
    ...(found ? [found] : []),
    ...borderWidthDeclarationDebts(property, value),
    ...fullRadiusDeclarationDebts(property, value),
  ];
}

/**
 * @param {string} property A CSS property, in CSS or script spelling.
 * @param {string} value
 * @param {boolean} [email] Whether the declaration is in an e-mail, where a step is written as its concrete value.
 * @returns {Debt[]} The debts of the declaration, with messages that name the variable to use, or the value in an e-mail: one at most, and one per value of a `font` shorthand.
 */
export function declarationDebts(property, value, email = false) {
  const key = `${email ? "email" : "css"}\u0000${property}\u0000${value}`;
  let found = declarationDebtCache.get(key);
  if (!found) {
    found = findDeclarationDebts(property, value, email);
    declarationDebtCache.set(key, found);
  }
  return found;
}
