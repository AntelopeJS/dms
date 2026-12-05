import {
  CONTROL_ATOMS,
  FULL_RADIUS,
  INPUT_ATOMS,
  LEADING_STEPS,
  RADIUS_STEPS_BY_USE,
  REM_PX,
  ROLE_OF_PALETTE,
  SHADOW_STEPS,
  SMALLEST_TEXT,
  TEXT_STEPS_BY_USE,
  THEME_TOKENS,
  TRACKING_STEPS,
  WEIGHT_STEPS_BY_USE,
  WHITE_AND_BLACK_TOKENS,
} from "./design-system-vocabulary.mjs";

/**
 * @typedef {import("./design-system-vocabulary.mjs").Step} Step
 * @typedef {"no-raw-control" | "no-hard-colour" | "no-off-scale-text" | "no-off-scale-typography" | "no-off-scale-radius" | "no-raw-shadow"} DesignRule
 * @typedef {{ rule: DesignRule, message: string }} Debt
 * @typedef {{ prefix: string, utility: string, suffix: string }} ClassParts
 * @typedef {"font" | "leading" | "tracking"} TypographyRoot
 */

const TEXT_SCALE =
  "text-3xs, text-2xs, text-xs, text-md, text-sm or text-base (10 to 16 px)";
const THEME_VARIABLES =
  "a theme variable such as var(--ui-primary), var(--ui-bg-elevated), var(--ui-text-muted) or var(--ui-chart-1)";

const COLOUR_ROOT =
  "bg|text|border(?:-[xytrblse])?|divide|ring(?:-offset)?|inset-ring|outline|decoration|accent|caret|fill|stroke|from|via|to|placeholder|(?:inset-|drop-|text-)?shadow";
const PALETTE_CLASS = new RegExp(
  `^(${COLOUR_ROOT})-(white|black|(${Object.keys(ROLE_OF_PALETTE).join("|")})-(\\d{2,3}))(?:/(\\S+))?$`,
);
const COLOUR_UTILITY = new RegExp(`^(?:${COLOUR_ROOT})$`);
const RADIUS_UTILITY = /^rounded(?:-(?:[trblse]|tl|tr|br|bl|ss|se|es|ee))?$/;
const SHADOW_UTILITY = /^(?:inset-|drop-|text-)?shadow$/;
const RADIUS_PROPERTY = /^border(?:-[a-z]+)*-radius$/;
const TYPE_HINT = /^([a-z-]+):(.*)$/s;
const LENGTH = /^(-?(?:\d+(?:\.\d*)?|\.\d+))(px|rem|em|%)?$/;
const MATH = /^(?:calc|clamp|min|max)\(/;
const HEX_COLOUR =
  /(?:^|[\s_,(:'"])#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})(?![\da-z-])/i;
const COLOUR_FUNCTION =
  /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(\s*[-+.\d]/i;
const COLOUR_CALL = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\([^()]*\)?/i;
const SINGLE_COLOUR =
  /^(?:#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(.*\))$/i;
const VAR_LAYER = /^var\(--[\w-]+(?:,.*)?\)$/;
const VAR_ONLY = /^var\((--[\w-]+)\)$/;
const HALO = /^(inset_)?0_0_0_(\d+)px(?:_(.+))?$/;
const KEYWORDS = new Set([
  "currentcolor",
  "inherit",
  "initial",
  "none",
  "revert",
  "revert-layer",
  "transparent",
  "unset",
]);

/** @type {Map<string, Debt | undefined>} */
const classDebts = new Map();

/**
 * @param {DesignRule} rule
 * @param {string} message
 * @returns {Debt} The debt.
 */
function debt(rule, message) {
  return { rule, message };
}

/**
 * @param {readonly string[]} items
 * @returns {string} `a, b or c`.
 */
function either(items) {
  return items.length < 2
    ? items.join("")
    : `${items.slice(0, -1).join(", ")} or ${items.at(-1)}`;
}

/**
 * @param {number} value
 * @returns {string} `value` with at most two decimals.
 */
function decimal(value) {
  return String(Number(value.toFixed(2)));
}

/**
 * @param {readonly Step[]} steps
 * @param {number} value
 * @returns {Step} The step closest to `value`, the first listed on a tie.
 */
function nearest(steps, value) {
  let best = steps[0];
  for (const step of steps)
    if (Math.abs(step[1] - value) < Math.abs(best[1] - value) - 1e-9)
      best = step;
  return best;
}

/**
 * @param {string} value
 * @returns {{ number: number, unit: string } | undefined} The number and unit of a single CSS length or number.
 */
function measure(value) {
  const match = LENGTH.exec(value.trim());
  return match ? { number: Number(match[1]), unit: match[2] ?? "" } : undefined;
}

/**
 * @param {string} value
 * @returns {number | undefined} `value` in px when it is an absolute length.
 */
function pixels(value) {
  const length = measure(value);
  if (length?.unit === "px") return length.number;
  if (length?.unit === "rem") return length.number * REM_PX;
  return undefined;
}

/**
 * @param {string} value
 * @returns {boolean} Whether `value` writes a colour as a literal.
 */
function hasColourLiteral(value) {
  return HEX_COLOUR.test(value) || COLOUR_FUNCTION.test(value);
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
  return {
    prefix: token.slice(0, cut + lead),
    utility: token.slice(cut + lead, token.length - tail).replace(/^-/, ""),
    suffix: tail ? "!" : "",
  };
}

/**
 * @param {ClassParts} parts
 * @param {string} utility
 * @returns {string} The class `parts` write with `utility` in place.
 */
function rewrite(parts, utility) {
  return `${parts.prefix}${utility}${parts.suffix}`;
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
 * @param {string} value
 * @returns {boolean} Whether every comma-separated layer of `value` is a `var(--…)` reference.
 */
function isTokenReference(value) {
  const layers = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < value.length; index++) {
    const char = value[index];
    if (char === "(") depth++;
    else if (char === ")") depth--;
    else if (char === "," && depth === 0) {
      layers.push(value.slice(start, index));
      start = index + 1;
    }
  }
  layers.push(value.slice(start));
  return layers.every((layer) =>
    VAR_LAYER.test(layer.replace(/_/g, " ").trim()),
  );
}

/**
 * @param {string} value
 * @returns {[step: string, detail: string] | undefined} The leading class closest to `value` and its value.
 */
function leadingStep(value) {
  const length = measure(value);
  if (!length) return undefined;
  if (length.unit === "" || length.unit === "em" || length.unit === "%") {
    const ratio = length.unit === "%" ? length.number / 100 : length.number;
    const [step, stepRatio] = nearest(LEADING_STEPS, ratio);
    return [step, String(stepRatio)];
  }
  const size = pixels(value);
  if (size === undefined) return undefined;
  return [`leading-${Math.round(size) / 4}`, `${Math.round(size)} px`];
}

/**
 * @param {string} value
 * @returns {[step: string, detail: string] | undefined} The letter-spacing class closest to `value` and its value.
 */
function trackingStep(value) {
  const length = measure(value);
  if (length?.unit !== "em") return undefined;
  const [step, spacing] = nearest(TRACKING_STEPS, length.number);
  return [step, `${spacing}em`];
}

/**
 * @param {string} value
 * @returns {[step: string, detail: string] | undefined} The weight class closest to `value` and its value.
 */
function weightStep(value) {
  const length = measure(value);
  if (length?.unit !== "") return undefined;
  const [step, weight] = nearest(WEIGHT_STEPS_BY_USE, length.number);
  return [step, String(weight)];
}

/** @type {Readonly<Record<TypographyRoot, [find: (value: string) => [string, string] | undefined, scale: string]>>} */
const TYPOGRAPHY = {
  font: [
    weightStep,
    "use font-normal, font-medium or font-semibold (400, 500 or 600)",
  ],
  leading: [
    leadingStep,
    "use leading-none, leading-tight, leading-snug, leading-normal, leading-relaxed or a spacing step such as leading-5",
  ],
  tracking: [
    trackingStep,
    "use tracking-tighter, tracking-tight, tracking-normal, tracking-wide, tracking-wider or tracking-widest",
  ],
};

/**
 * @param {string} token
 * @param {ClassParts} parts
 * @param {string} value
 * @param {string} modifier
 * @returns {Debt} The text size debt of `token`.
 */
function textDebt(token, parts, value, modifier) {
  const size = pixels(value);
  if (size === undefined || size < SMALLEST_TEXT)
    return debt(
      "no-off-scale-text",
      `'${token}' is off the type scale: use ${TEXT_SCALE}, or give the reason in an eslint-disable comment.`,
    );
  const [step, stepSize] = nearest(TEXT_STEPS_BY_USE, size);
  const leading = modifier.startsWith("[")
    ? leadingStep(modifier.slice(1, -1))?.[0].replace(/^leading-/, "")
    : modifier;
  const utility = leading ? `${step}/${leading}` : step;
  return debt(
    "no-off-scale-text",
    `Use ${rewrite(parts, utility)} (${decimal(stepSize)} px) instead of '${token}': text sizes come from the type scale.`,
  );
}

/**
 * @param {string} token
 * @param {ClassParts} parts
 * @param {TypographyRoot} root
 * @param {string} value
 * @returns {Debt} The weight, leading or letter-spacing debt of `token`.
 */
function typographyDebt(token, parts, root, value) {
  const [find, scale] = TYPOGRAPHY[root];
  const step = find(value);
  if (!step)
    return debt(
      "no-off-scale-typography",
      `'${token}' is off the type scale: ${scale}.`,
    );
  return debt(
    "no-off-scale-typography",
    `Use ${rewrite(parts, step[0])} (${step[1]}) instead of '${token}': weights, line heights and letter spacing come from the type scale.`,
  );
}

/**
 * @param {string} value
 * @returns {[step: string, detail: string] | undefined} The radius step of `value` and its size.
 */
function radiusStep(value) {
  const length = measure(value);
  const size = pixels(value);
  if (length?.number === 0) return ["none", ""];
  if (
    (length?.unit === "%" && length.number >= 50) ||
    (size ?? 0) >= FULL_RADIUS
  )
    return ["full", ""];
  if (size === undefined) return undefined;
  const [step, stepSize] = nearest(RADIUS_STEPS_BY_USE, size);
  return [step, ` (${decimal(stepSize)} px)`];
}

/**
 * @param {string} token
 * @param {ClassParts} parts
 * @param {string} root
 * @param {string} value
 * @returns {Debt} The radius debt of `token`.
 */
function radiusDebt(token, parts, root, value) {
  const step = radiusStep(value);
  if (!step)
    return debt(
      "no-off-scale-radius",
      `'${token}' is off the radius scale: use rounded-xs, rounded-sm, rounded-md, rounded-lg, rounded-xl or rounded-full.`,
    );
  return debt(
    "no-off-scale-radius",
    `Use ${rewrite(parts, `${root}-${step[0]}`)}${step[1]} instead of '${token}': radii come from the radius scale.`,
  );
}

/**
 * @param {string} token
 * @param {ClassParts} parts
 * @param {string} root
 * @param {string} value
 * @returns {Debt} The shadow debt of `token`.
 */
function shadowDebt(token, parts, root, value) {
  const halo = root === "shadow" ? HALO.exec(value) : null;
  if (!halo)
    return debt(
      "no-raw-shadow",
      `'${token}' draws a raw shadow: use ${either(SHADOW_STEPS[root] ?? [])}.`,
    );
  const ring = halo[1] ? "inset-ring" : "ring";
  const colour = halo[3] ?? "";
  const reference = VAR_ONLY.exec(colour)?.[1];
  const tint = reference ? ` ${rewrite(parts, `${ring}-(${reference})`)}` : "";
  const advice =
    colour && !reference ? ", coloured by a theme role or token" : "";
  return debt(
    "no-raw-shadow",
    `Use ${rewrite(parts, `${ring}-${halo[2]}`)}${tint} instead of '${token}': a halo is a ring${advice}.`,
  );
}

/**
 * @param {string} token
 * @param {string} root
 * @returns {Debt} The debt of a literal colour in `token`.
 */
function literalColourDebt(token, root) {
  const tokens = THEME_TOKENS[root.replace(/-[xytrblse]$/, "")];
  let choices = THEME_VARIABLES;
  if (tokens)
    choices = `a role such as ${root}-primary, or ${either(tokens.map((name) => `${root}-${name}`))}`;
  else if (root)
    choices = `a role such as ${root}-primary, or a theme variable such as ${root}-(--ui-primary)`;
  return debt(
    "no-hard-colour",
    `'${token}' hard-codes a colour: use ${choices}.`,
  );
}

/**
 * @param {string} token
 * @param {ClassParts} parts
 * @param {RegExpExecArray} match
 * @returns {Debt} The debt of a Tailwind palette class.
 */
function paletteDebt(token, parts, match) {
  const [, root, colour, palette, shade, opacity] = match;
  const alpha = opacity ? `/${opacity}` : "";
  if (palette) {
    const role = ROLE_OF_PALETTE[palette];
    return debt(
      "no-hard-colour",
      `Use ${rewrite(parts, `${root}-(--ui-color-${role}-${shade})${alpha}`)} instead of '${token}': colours come from the theme roles, here ${role}.`,
    );
  }
  const exact = WHITE_AND_BLACK_TOKENS[root]?.[colour];
  if (!exact) return literalColourDebt(token, root);
  return debt(
    "no-hard-colour",
    `Use ${rewrite(parts, `${root}-${exact}${alpha}`)} instead of '${token}': colours come from the theme.`,
  );
}

/**
 * @param {string} token
 * @param {ClassParts} parts
 * @param {string} property
 * @param {string} value
 * @returns {Debt | undefined} The debt of a Tailwind arbitrary property such as `[font-size:13px]`.
 */
function propertyDebt(token, parts, property, value) {
  if (property === "box-shadow" || property === "text-shadow")
    return isTokenReference(value)
      ? undefined
      : shadowDebt(
          token,
          parts,
          property === "box-shadow" ? "shadow" : "text-shadow",
          value,
        );
  if (value.includes("var(--") || KEYWORDS.has(value.toLowerCase()))
    return undefined;
  if (property === "font-size") return textDebt(token, parts, value, "");
  if (property === "font-weight")
    return typographyDebt(token, parts, "font", value);
  if (property === "line-height")
    return typographyDebt(token, parts, "leading", value);
  if (property === "letter-spacing")
    return typographyDebt(token, parts, "tracking", value);
  if (RADIUS_PROPERTY.test(property))
    return radiusDebt(token, parts, "rounded", value);
  return hasColourLiteral(value) ? literalColourDebt(token, "") : undefined;
}

/**
 * @param {string} token
 * @param {ClassParts} parts
 * @param {string} root
 * @param {string} raw
 * @param {string} modifier
 * @returns {Debt | undefined} The debt of a Tailwind arbitrary value such as `text-[13px]`.
 */
function arbitraryDebt(token, parts, root, raw, modifier) {
  const { hint, value } = hinted(raw);
  if (KEYWORDS.has(value.toLowerCase())) return undefined;
  if (SHADOW_UTILITY.test(root)) {
    if (isTokenReference(value)) return undefined;
    if (hint !== "color" && !SINGLE_COLOUR.test(value))
      return shadowDebt(token, parts, root, value);
  }
  if (hasColourLiteral(value))
    return COLOUR_UTILITY.test(root)
      ? literalColourDebt(token, root)
      : undefined;
  if (value.includes("var(--") || hint === "color") return undefined;
  if (RADIUS_UTILITY.test(root)) return radiusDebt(token, parts, root, value);
  if (root === "text")
    return measure(value) || MATH.test(value)
      ? textDebt(token, parts, value, modifier)
      : undefined;
  if (root === "font")
    return measure(value)
      ? typographyDebt(token, parts, root, value)
      : undefined;
  if (root === "leading" || root === "tracking")
    return typographyDebt(token, parts, root, value);
  return undefined;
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
 * @returns {Debt | undefined} The debt of one Tailwind class.
 */
function findClassDebt(token) {
  const parts = partsOf(token);
  const { utility } = parts;
  if (utility.startsWith("[") && utility.endsWith("]")) {
    const colon = utility.indexOf(":");
    return colon > 1
      ? propertyDebt(
          token,
          parts,
          utility.slice(1, colon),
          utility.slice(colon + 1, -1),
        )
      : undefined;
  }
  const open = utility.indexOf("-[");
  if (open > 0) {
    const close = closingBracket(utility, open + 1);
    const rest = utility.slice(close + 1);
    if (close < 0 || (rest && !rest.startsWith("/"))) return undefined;
    return arbitraryDebt(
      token,
      parts,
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
 * @param {string} text
 * @returns {Debt | undefined} The debt, naming the theme variables to use.
 */
export function colourValueDebt(text) {
  const withoutArbitraryValues = text.replace(/\[[^\]]*\]/g, "[]");
  if (!hasColourLiteral(withoutArbitraryValues)) return undefined;
  const literal = (
    HEX_COLOUR.exec(withoutArbitraryValues)?.[0] ??
    COLOUR_CALL.exec(withoutArbitraryValues)?.[0] ??
    ""
  )
    .replace(/^[\s_,(:'"]/, "")
    .trim();
  return debt(
    "no-hard-colour",
    `'${literal}' hard-codes a colour: use ${THEME_VARIABLES}.`,
  );
}

/**
 * @param {string} element
 * @param {string | undefined} type
 * @returns {Debt | undefined} The debt, naming the atom to use.
 */
export function controlDebt(element, type) {
  if (!Object.hasOwn(CONTROL_ATOMS, element)) return undefined;
  if (element === "input" && type === "hidden") return undefined;
  const atom =
    element === "input" && type && Object.hasOwn(INPUT_ATOMS, type)
      ? INPUT_ATOMS[type]
      : CONTROL_ATOMS[element];
  return debt(
    "no-raw-control",
    `Use <${atom}> instead of a raw <${element}>: controls come from the design system's atoms.`,
  );
}
