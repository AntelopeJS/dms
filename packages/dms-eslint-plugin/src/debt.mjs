import {
  scaleOfProperty,
  utilityOfProperty,
  utilityOfRoot,
} from "./properties.mjs";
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
  measure,
  namedColourIn,
  splitTopLevel,
} from "./values.mjs";
import {
  ATOM_CONTROLS,
  CONTROL_ATOMS,
  INPUT_ATOMS,
  ROLE_OF_PALETTE,
  SHADOW_STEPS,
  THEME_TOKENS,
  WHITE_AND_BLACK_TOKENS,
} from "./vocabulary.mjs";

/**
 * @typedef {import("./properties.mjs").Scale} Scale
 * @typedef {import("./scales.mjs").Fix} Fix
 * @typedef {"no-raw-control" | "no-hard-colour" | "no-off-scale-text" | "no-off-scale-typography" | "no-off-scale-radius" | "no-raw-shadow" | "no-off-scale-spacing" | "no-unknown-variable"} DesignRule
 * @typedef {{ offset: number, length: number }} Within
 * @typedef {{ rule: DesignRule, message: string, within?: Within }} Debt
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
 * @typedef {(subject: Subject, root: string, value: string, modifier: string) => Debt | undefined} ScaleDebt
 */

const TEXT_STEPS = ["3xs", "2xs", "xs", "md", "sm", "base"];
const TEXT_SCALE = "(10 to 16 px)";
const TYPOGRAPHY_REASON =
  "weights, line heights and letter spacing come from the type scale";
const THEME_VARIABLES =
  "a theme variable such as var(--ui-primary), var(--ui-bg-elevated), var(--ui-text-muted) or var(--ui-chart-1)";

const COLOUR_ROOT =
  "bg|text|border(?:-[xytrblse])?|divide|ring(?:-offset)?|inset-ring|outline|decoration|accent|caret|fill|stroke|from|via|to|placeholder|(?:inset-|drop-|text-)?shadow";
const PALETTE_CLASS = new RegExp(
  `^(${COLOUR_ROOT})-(white|black|(${Object.keys(ROLE_OF_PALETTE).join("|")})-(\\d{2,3}))(?:/(\\S+))?$`,
);
const COLOUR_UTILITY = new RegExp(`^(?:${COLOUR_ROOT})$`);
const SHADOW_UTILITY = /^(?:inset-|drop-|text-)?shadow$/;
const OVERLAY_ROOT = /^(?:from|via|to)$/;
const TYPE_HINT = /^([a-z-]+):(.*)$/s;
const VAR_ONLY = /^var\((--[\w-]+)\)$/;
const SHADOW_TOKEN = /^(?:inset-|drop-|text-)?shadow-\((--[\w-]+)\)$/;
const HALO = /^(inset )?0 0 0 (\d+)px(?: (.+))?$/;
const NO_SHADOW = /^(?:inset )?0(?:px)? 0(?:px)? 0(?:px)? 0(?:px)?(?: .+)?$/;
const IMPORTANT = /\s*!important\s*$/i;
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

/** @type {Map<string, Debt | undefined>} */
const declarationDebts = new Map();

/**
 * @param {DesignRule} rule
 * @param {string} message
 * @param {Within} [within] Where in the declaration's value the debt sits, when it is a part of it.
 * @returns {Debt} The debt.
 */
function debt(rule, message, within) {
  return within ? { rule, message, within } : { rule, message };
}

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
function stepOf(root, name) {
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
function classOf(parts, fix) {
  const sign = parts.negative !== fix.negative ? "-" : "";
  const modifier = fix.modifier ? `/${fix.modifier}` : "";
  return `${parts.prefix}${sign}${fix.root}-${fix.name}${modifier}${parts.suffix}`;
}

/**
 * @param {string} token
 * @param {ClassParts} parts
 * @returns {Subject} The subject of a Tailwind class.
 */
function classSubject(token, parts) {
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
  };
}

/**
 * @param {string} property
 * @param {string} value
 * @returns {Subject} The subject of a CSS declaration.
 */
function declarationSubject(property, value) {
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
    halo: () => "var(--shadow-halo)",
    haloReason: () => "a halo is the shadow-halo token",
  };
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
  if (readsVariable(value)) return undefined;
  const measured = measureText(value, modifier);
  if (!measured) return undefined;
  const addStep = `or add a step to the type scale in design/`;
  if ("off" in measured)
    return debt(
      "no-off-scale-text",
      measured.off === "smallest"
        ? `'${subject.quoted}' is under the smallest text step: use ${subject.step("text", "3xs")} (10 px), ${addStep}.`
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
    `use ${either(["normal", "medium", "semibold"].map((name) => subject.step("font", name)))} (400, 500 or 600)`,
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
    if (readsVariable(value)) return undefined;
    const measured = measureValue(value);
    if ("off" in measured)
      return debt(
        "no-off-scale-typography",
        `'${subject.quoted}' is off the type scale: ${TYPOGRAPHY_ADVICE[scale](subject)}.`,
      );
    if (subject.fix(measured.fix) === value) return undefined;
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
    const measured = measureRadius(text, root);
    if ("off" in measured) off = true;
    else if (subject.fix(measured.fix) !== text)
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
    if (fix && subject.fix(fix) !== text) replacements.push({ text, fix });
  }
  return replacements.length
    ? debt(
        "no-off-scale-spacing",
        subject.replace(
          replacements,
          "spacing comes from the spacing scale, a multiple of 0.25 times --spacing",
        ),
      )
    : undefined;
}

/**
 * @param {Subject} subject
 * @param {string} root
 * @param {string} value
 * @returns {Debt | undefined} The shadow debt of `value`.
 */
function shadowDebt(subject, root, value) {
  if (isTokenReference(value) || NO_SHADOW.test(value)) return undefined;
  const halo = root === "shadow" ? HALO.exec(value) : null;
  if (!halo)
    return debt(
      "no-raw-shadow",
      `'${subject.quoted}' draws a raw shadow: use ${either((SHADOW_STEPS[root] ?? []).map(subject.shadowStep))}.`,
    );
  const colour = halo[3] ?? "";
  const reference = VAR_ONLY.exec(colour)?.[1];
  const advice =
    colour && !reference ? " coloured by a theme role or token" : "";
  return debt(
    "no-raw-shadow",
    `Use ${subject.halo(halo[2], Boolean(halo[1]), reference)} instead of '${subject.quoted}': ${subject.haloReason(advice)}.`,
  );
}

/**
 * @param {Subject} subject
 * @param {string} root The colour utility root, or an empty string for a property.
 * @param {string} found
 * @param {Within} [within]
 * @returns {Debt} The debt of a literal colour.
 */
function literalColourDebt(subject, root, found, within) {
  const tokens = THEME_TOKENS[root.replace(/-[xytrblse]$/, "")];
  let choices = THEME_VARIABLES;
  if (tokens)
    choices = `a role such as ${root}-primary, or ${either(tokens.map((name) => `${root}-${name}`))}`;
  else if (root)
    choices = `a role such as ${root}-primary, or a theme variable such as ${root}-(--ui-primary)`;
  return debt(
    "no-hard-colour",
    `'${subject.colour(found)}' hard-codes a colour: use ${choices}.`,
    within,
  );
}

/**
 * @param {boolean} named Whether a colour keyword counts.
 * @returns {ScaleDebt} The debt of a colour written as a literal or, when `named`, as a keyword.
 */
function colourDebt(named) {
  return (subject, _root, value) => {
    const found = hasColourLiteral(value)
      ? colourLiteralIn(value)
      : named
        ? namedColourIn(value)
        : undefined;
    return found === undefined
      ? undefined
      : literalColourDebt(subject, "", found, {
          offset: Math.max(0, value.indexOf(found)),
          length: found.length,
        });
  };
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
 * @param {string} token
 * @returns {ClassParts} The parts of `token`.
 */
function partsOf(token) {
  let depth = 0;
  let cut = 0;
  for (let index = 0; index < token.length; index++) {
    const char = token[index];
    if (char === "[" || char === "(") depth++;
    else if (char === "]" || char === ")") depth--;
    else if (char === ":" && depth === 0) cut = index + 1;
  }
  const lead = token[cut] === "!" ? 1 : 0;
  const tail = token.endsWith("!") && token.length > cut + lead ? 1 : 0;
  const utility = token.slice(cut + lead, token.length - tail);
  return {
    prefix: token.slice(0, cut + lead),
    negative: utility.startsWith("-"),
    utility: utility.replace(/^-/, ""),
    suffix: tail ? "!" : "",
  };
}

/**
 * @param {string} raw
 * @returns {{ hint: string, value: string }} The hint, empty when there is none, and the value.
 */
function hinted(raw) {
  const match = TYPE_HINT.exec(raw);
  return match ? { hint: match[1], value: match[2] } : { hint: "", value: raw };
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
 * @param {string} utility
 * @param {number} open
 * @returns {number} The index of the `]` that closes the `[` at `open`, or -1.
 */
function closingBracket(utility, open) {
  let depth = 0;
  for (let index = open; index < utility.length; index++) {
    if (utility[index] === "[") depth++;
    else if (utility[index] === "]" && --depth === 0) return index;
  }
  return -1;
}

/**
 * @param {string} token
 * @param {ClassParts} parts
 * @param {RegExpExecArray} match
 * @returns {Debt} The debt of a Tailwind palette class.
 */
function paletteDebt(token, parts, match) {
  const [, root, colour, palette, shade, opacity] = match;
  const subject = classSubject(token, parts);
  const alpha = opacity ? `/${opacity}` : "";
  if (palette) {
    const role = ROLE_OF_PALETTE[palette];
    const category =
      role === "neutral" || role === "primary"
        ? ""
        : `, or ${root}-data-1 to ${root}-data-8 for a category`;
    return debt(
      "no-hard-colour",
      `Use ${classOf(parts, stepOf(root, `(--ui-color-${role}-${shade})${alpha}`))} instead of '${token}': colours come from the theme roles, here ${role}${category}.`,
    );
  }
  const exact = WHITE_AND_BLACK_TOKENS[root]?.[colour];
  const overlay = colour === "black" ? "media-overlay" : "on-media-overlay";
  if (exact) {
    const picture = colour === "black" ? "bg" : "text";
    const media =
      root === picture
        ? `, or ${classOf(parts, stepOf(root, `${overlay}${alpha}`))} over a picture`
        : "";
    return debt(
      "no-hard-colour",
      `Use ${classOf(parts, stepOf(root, `${exact}${alpha}`))} instead of '${token}': colours come from the theme${media}.`,
    );
  }
  if (colour === "black" && OVERLAY_ROOT.test(root))
    return debt(
      "no-hard-colour",
      `Use ${classOf(parts, stepOf(root, `media-overlay${alpha}`))} instead of '${token}': a scrim over a picture is the media overlay.`,
    );
  return literalColourDebt(subject, root, token);
}

/**
 * @param {string} token
 * @returns {Debt | undefined} The debt of one Tailwind class.
 */
function findClassDebt(token) {
  const parts = partsOf(token);
  const subject = classSubject(token, parts);
  const { utility } = parts;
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
    return arbitraryDebt(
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
 * @param {string} property A CSS property, in CSS or script spelling.
 * @param {string} value
 * @returns {Debt | undefined} The debt of the declaration, with a message that names the variable to use.
 */
export function declarationDebt(property, value) {
  const key = `${property}\u0000${value}`;
  if (!declarationDebts.has(key))
    declarationDebts.set(
      key,
      propertyDebt(declarationSubject(property, value), property, value),
    );
  return declarationDebts.get(key);
}

/**
 * @param {string} text
 * @returns {Debt | undefined} The debt of a colour literal in a string, naming the theme variables to use.
 */
export function colourValueDebt(text) {
  const withoutArbitraryValues = text.replace(/\[[^\]]*\]/g, "[]");
  if (!hasColourLiteral(withoutArbitraryValues)) return undefined;
  return debt(
    "no-hard-colour",
    `'${colourLiteralIn(withoutArbitraryValues)}' hard-codes a colour: use ${THEME_VARIABLES}.`,
  );
}

/**
 * @param {string} name
 * @returns {Debt} The debt of a CSS variable that the design, the settings and the file do not name.
 */
export function unknownVariableDebt(name) {
  return debt(
    "no-unknown-variable",
    `'${name}' is no variable of the design: use a token such as --ui-primary, or add it to design/.`,
  );
}

/**
 * @param {string} element
 * @param {string | undefined} type
 * @returns {string} The control `element` is in `ATOM_CONTROLS`: `button`, `label` or `input:<type>`.
 */
function controlKey(element, type) {
  return element === "input" && type ? `input:${type}` : element;
}

/**
 * @param {string} atomKey
 * @returns {string} The case an atom is for, as words: `dropZone` gives `drop zone`.
 */
function caseOf(atomKey) {
  return atomKey.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`);
}

/**
 * @param {string} control
 * @returns {string[]} Each registered atom for `control`, as `<DmsDropZone> for a drop zone`.
 */
function registeredAtoms(control) {
  return Object.entries(ATOM_CONTROLS)
    .filter(([, { controls }]) => controls.includes(control))
    .map(([key, { component }]) => `<${component}> for a ${caseOf(key)}`);
}

/**
 * @param {string} element
 * @param {string | undefined} type
 * @param {string} [marker] The value of a static `data-dms-atom` attribute on the element.
 * @returns {Debt | undefined} The debt, naming the atom to use. An element that marks itself as the control of an atom registered for it has none.
 */
export function controlDebt(element, type, marker) {
  if (!Object.hasOwn(CONTROL_ATOMS, element)) return undefined;
  if (element === "input" && type === "hidden") return undefined;
  const control = controlKey(element, type);
  if (
    marker !== undefined &&
    Object.hasOwn(ATOM_CONTROLS, marker) &&
    ATOM_CONTROLS[marker].controls.includes(control)
  )
    return undefined;
  const atom =
    element === "input" && type && Object.hasOwn(INPUT_ATOMS, type)
      ? INPUT_ATOMS[type]
      : CONTROL_ATOMS[element];
  const registered = registeredAtoms(control);
  const alternative = registered.length ? `, or ${either(registered)}` : "";
  return debt(
    "no-raw-control",
    `Use <${atom}> instead of a raw <${element}>${alternative}: controls come from the design system's atoms.`,
  );
}
