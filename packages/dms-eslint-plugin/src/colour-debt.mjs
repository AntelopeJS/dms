import { classOf, classSubject, stepOf } from "./subjects.mjs";
import {
  colourLiteralIn,
  colourLiteralsIn,
  either,
  hasColourLiteral,
  namedColourIn,
} from "./values.mjs";
import {
  ROLE_OF_PALETTE,
  THEME_TOKENS,
  WHITE_AND_BLACK_TOKENS,
} from "./vocabulary.mjs";

/**
 * @typedef {import("./debt.mjs").Debt} Debt
 * @typedef {import("./debt.mjs").Within} Within
 * @typedef {import("./debt.mjs").ScaleDebt} ScaleDebt
 * @typedef {import("./subjects.mjs").ClassParts} ClassParts
 * @typedef {import("./subjects.mjs").Subject} Subject
 */

const THEME_VARIABLES =
  "a theme variable such as var(--ui-primary), var(--ui-bg-elevated), var(--ui-text-muted) or var(--ui-chart-1)";
const EMAIL_COLOURS =
  "a light colour of the design that virtual:dms-design/resolved gives, since a mail client reads no theme variable";

export const COLOUR_ROOT =
  "bg|text|border(?:-[xytrblse])?|divide|ring(?:-offset)?|inset-ring|outline|decoration|accent|caret|fill|stroke|from|via|to|placeholder|(?:inset-|drop-|text-)?shadow";
export const PALETTE_CLASS = new RegExp(
  `^(${COLOUR_ROOT})-(white|black|(${Object.keys(ROLE_OF_PALETTE).join("|")})-(\\d{2,3}))(?:/(\\S+))?$`,
);
const OVERLAY_ROOT = /^(?:from|via|to)$/;

/**
 * @param {string} message
 * @param {Within} [within] Where in the declaration's value the colour sits, when it is a part of it.
 * @returns {Debt} The `no-hard-colour` debt.
 */
function hardColour(message, within) {
  return within
    ? { rule: "no-hard-colour", message, within }
    : { rule: "no-hard-colour", message };
}

/**
 * @param {Subject} subject
 * @param {string} root The colour utility root, or an empty string for a property.
 * @param {string} found
 * @param {Within} [within]
 * @returns {Debt} The debt of a literal colour.
 */
export function literalColourDebt(subject, root, found, within) {
  const tokens = THEME_TOKENS[root.replace(/-[xytrblse]$/, "")];
  let choices = THEME_VARIABLES;
  if (subject.email) choices = EMAIL_COLOURS;
  else if (tokens)
    choices = `a role such as ${root}-primary, or ${either(tokens.map((name) => `${root}-${name}`))}`;
  else if (root)
    choices = `a role such as ${root}-primary, or a theme variable such as ${root}-(--ui-primary)`;
  return hardColour(
    `'${subject.colour(found)}' hard-codes a colour: use ${choices}.`,
    within,
  );
}

/**
 * @param {boolean} named Whether a colour keyword counts.
 * @returns {ScaleDebt} The debt of a colour written as a literal or, when `named`, as a keyword.
 */
export function colourDebt(named) {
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

/**
 * @param {string} token
 * @param {ClassParts} parts
 * @param {RegExpExecArray} match
 * @returns {Debt} The debt of a Tailwind palette class.
 */
export function paletteDebt(token, parts, match) {
  const [, root, colour, palette, shade, opacity] = match;
  const subject = classSubject(token, parts);
  const alpha = opacity ? `/${opacity}` : "";
  if (palette) {
    const role = ROLE_OF_PALETTE[palette];
    const category =
      role === "neutral" || role === "primary"
        ? ""
        : `, or ${root}-data-1 to ${root}-data-8 for a category`;
    return hardColour(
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
    return hardColour(
      `Use ${classOf(parts, stepOf(root, `${exact}${alpha}`))} instead of '${token}': colours come from the theme${media}.`,
    );
  }
  if (colour === "black" && OVERLAY_ROOT.test(root))
    return hardColour(
      `Use ${classOf(parts, stepOf(root, `media-overlay${alpha}`))} instead of '${token}': a scrim over a picture is the media overlay.`,
    );
  return literalColourDebt(subject, root, token);
}

/**
 * @param {string} text
 * @param {boolean} email Whether the string is in an e-mail, which reads no theme variable.
 * @returns {{ found: Debt, index: number, length: number }[]} The debt of each colour literal in a string, in the order of the text, naming the theme variables to use, or in an e-mail the resolved design. A colour inside `[…]` is the class reader's.
 */
export function colourValueDebts(text, email) {
  const withoutArbitraryValues = text.replace(
    /\[[^\]]*\]/g,
    (match) => `[${" ".repeat(match.length - 2)}]`,
  );
  return colourLiteralsIn(withoutArbitraryValues).map(
    ({ text: literal, index }) => ({
      index,
      length: literal.length,
      found: hardColour(
        `'${literal.trim()}' hard-codes a colour: use ${email ? EMAIL_COLOURS : THEME_VARIABLES}.`,
      ),
    }),
  );
}
