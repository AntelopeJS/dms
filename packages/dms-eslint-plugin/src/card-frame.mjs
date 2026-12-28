import { partsOf } from "./class-tokens.mjs";
import { isFullRadius } from "./full-radius.mjs";
import { kebabProperty } from "./properties.mjs";
import { ringHaloDebts } from "./ring-halos.mjs";
import { IMPORTANT } from "./subjects.mjs";
import {
  blocksOf,
  surfaceOfClass,
  surfacesOfDeclaration,
} from "./surface-shadow.mjs";
import { measure, splitTopLevel } from "./values.mjs";

/**
 * @typedef {import("./debt.mjs").Debt} Debt
 * @typedef {import("./subjects.mjs").ClassParts} ClassParts
 * @typedef {{ property: string, value: string, block?: number }} Declared
 * @typedef {{ text: string, block?: number }} Applied
 * @typedef {{ index: number, found: Debt }} Found
 * @typedef {{ token: string, parts: ClassParts }} Read
 */

const RULE = "no-fixed-card-frame";
const RADIUS = "--dms-radius-card";
const WIDTH = "--dms-card-border-width";
const RADIUS_REASON = `a card takes its corner radius from ${RADIUS}, which the design themes`;
const WIDTH_REASON = `a card takes its border width from ${WIDTH}, which the design's surface atom sets`;

/** @param {string} name */
const readerOf = (name) => new RegExp(`${name}(?![\\w-])`);
const READS_RADIUS = readerOf(RADIUS);
const READS_WIDTH = readerOf(WIDTH);
const INHERITED_OR_PILL =
  /^(?:inherit|initial|unset|revert|revert-layer)$|--radius-pill(?![\w-])/i;
const WIDTH_KEYWORD = /^(?:thin|medium|thick)$/i;
const WIDTH_TOKEN = /^var\(\s*--border-width-/;

/** Every corner at once; a side or a corner (`rounded-t-lg`, `rounded-bl-none`) is a card joined to a neighbour, and `rounded-none`, `-pill` and `-full` are no step of the card's radius. */
const CORNERS = /^rounded(?:-(?:xs|sm|md|lg|xl|2xl|3xl|4xl|(\[.+\]|\(.+\))))?$/;
/** Every side at once; a side (`border-b-thin`) is a divider, and a style, a color or `border-0` is no width a design sets. */
const SIDES = /^border(?:-(thin|thick|\d+(?:\.\d+)?|\[.+\]|\(length:.+\)))?$/;
/** The width of a ring, the line a card drawn by a Nuxt UI component takes for its border; a colour, `ring-inset` and an offset are no width. */
const RING = /^ring(?:-(\d+|\[.+\]|\(length:.+\)))?$/;

const PILL_CLASS = /^rounded-(?:pill|full)$/;

/**
 * @param {string} utility
 * @returns {boolean} Whether the class rounds every corner to a pill or a full radius.
 */
function isPillClass(utility) {
  const written = CORNERS.exec(utility)?.[1];
  return (
    PILL_CLASS.test(utility) ||
    (written !== undefined && isFullRadius(written.slice(1, -1)))
  );
}

/**
 * @param {Read[]} read
 * @returns {boolean} Whether the string draws a card: a class that reads the card's variables or `dms-card`, or the card surface on a string that marks no control and is no pill, which is a button or a chip on the card surface.
 */
function isCardString(read) {
  const strong = read.some(({ parts: { prefix, negative, utility } }) => {
    if (negative || (prefix !== "" && prefix !== "!")) return false;
    return (
      utility === "dms-card" ||
      (utility.startsWith("rounded") && READS_RADIUS.test(utility)) ||
      ((utility.startsWith("border") || utility.startsWith("ring")) &&
        READS_WIDTH.test(utility))
    );
  });
  if (strong) return true;
  const surfaces = new Set(
    read.flatMap(({ parts }) => surfaceOfClass(parts) ?? []),
  );
  return (
    surfaces.has("card") &&
    !surfaces.has("control") &&
    !read.some(({ parts }) => isPillClass(parts.utility))
  );
}

/**
 * @param {string} utility
 * @returns {boolean} Whether the class sets the radius of every corner to a value the design does not own.
 */
function isFixedRadiusClass(utility) {
  const match = CORNERS.exec(utility);
  if (!match) return false;
  const [, written] = match;
  return written === undefined || isFixedRadius(written.slice(1, -1));
}

/**
 * @param {string} written The bracket or the parenthesis of a border class, as written.
 * @returns {boolean} Whether it is a width the design does not own: a length, a calc, or a variable hinted `length:`.
 */
function isFixedWidthValue(written) {
  const inner = written.slice(1, -1);
  if (READS_WIDTH.test(inner)) return false;
  if (written.startsWith("(")) return true;
  const hinted = /^([a-z-]+):(.*)$/s.exec(inner);
  if (hinted) return hinted[1] === "length";
  const length = measure(inner.replace(/_/g, " "));
  if (length) return length.unit !== "" && length.number !== 0;
  return /^calc\(/i.test(inner);
}

/**
 * @param {string} utility
 * @returns {boolean} Whether the class sets the border width of every side to a width the design does not own.
 */
function isFixedWidthClass(utility) {
  return isFixedWidthMatch(SIDES.exec(utility));
}

/**
 * @param {ClassParts} parts
 * @returns {boolean} Whether the class sets, in every state, the width of a ring to a width the design does not own; a ring under a variant is a focus or a hover state, no frame.
 */
function isFixedRingClass({ prefix, utility }) {
  if (prefix !== "" && prefix !== "!") return false;
  return isFixedWidthMatch(RING.exec(utility));
}

/**
 * @param {RegExpExecArray | null} match A match of {@link SIDES} or {@link RING}, its width in its first group.
 * @returns {boolean} Whether the width it writes is one the design does not own: the default one, a step, a number or a fixed value.
 */
function isFixedWidthMatch(match) {
  if (!match) return false;
  const [, written] = match;
  if (written === undefined || written === "thin" || written === "thick")
    return true;
  return /^\d/.test(written)
    ? Number(written) !== 0
    : isFixedWidthValue(written);
}

/**
 * @param {Read} read
 * @returns {Debt | undefined} The debt of a class that fixes the radius or the border width of a card, with the card's variable as its fix.
 */
function classDebt({ token, parts }) {
  const { prefix, negative, utility, suffix } = parts;
  if (negative) return undefined;
  if (isFixedRingClass(parts)) {
    const replacement = `${prefix}ring-(length:${WIDTH})${suffix}`;
    return {
      rule: RULE,
      message: `Use ${replacement} instead of '${token}': ${WIDTH_REASON}.`,
      replacement,
    };
  }
  if (isFixedRadiusClass(utility)) {
    const replacement = `${prefix}rounded-(${RADIUS})${suffix}`;
    return {
      rule: RULE,
      message: `Use ${replacement} instead of '${token}': ${RADIUS_REASON}.`,
      replacement,
    };
  }
  if (isFixedWidthClass(utility)) {
    const replacement = `${prefix}border-(length:${WIDTH})${suffix}`;
    return {
      rule: RULE,
      message: `Use ${replacement} instead of '${token}': ${WIDTH_REASON}.`,
      replacement,
    };
  }
  return undefined;
}

/**
 * A fixed radius or border width on a string that draws a card sets the same
 * corners and the same line under every design: each class that writes one,
 * reported on its class. A ring that draws a halo is no line of the frame.
 *
 * @param {readonly string[]} tokens The classes of one string, in order; an empty one is no class.
 * @returns {Found[]} The debt of each fixed radius and border width class, by its index in `tokens`.
 */
export function cardFrameDebts(tokens) {
  const read = tokens.map((token) => ({ token, parts: partsOf(token) }));
  if (!isCardString(read)) return [];
  const halos = new Set(ringHaloDebts(tokens).map(({ index }) => index));
  return read.flatMap((item, index) => {
    const found = halos.has(index) ? undefined : classDebt(item);
    return found ? [{ index, found }] : [];
  });
}

/**
 * @param {string} text One component of a `border-radius` value, or the value of a radius class.
 * @returns {boolean} Whether it is a radius the design does not own: not the card's variable, a pill or a full radius, a zero or a CSS-wide keyword.
 */
function isFixedRadius(text) {
  if (READS_RADIUS.test(text) || INHERITED_OR_PILL.test(text)) return false;
  if (isFullRadius(text) || text === "none") return false;
  return measure(text)?.number !== 0;
}

/**
 * @param {string} text One component of a `border` or `border-width` value.
 * @returns {boolean} Whether it is a width the design does not own: a keyword, a length, or a border width token.
 */
function isFixedWidth(text) {
  if (READS_WIDTH.test(text)) return false;
  if (WIDTH_KEYWORD.test(text) || WIDTH_TOKEN.test(text)) return true;
  const length = measure(text);
  if (length) return length.unit !== "" && length.number !== 0;
  return /^calc\(.*--border-width-/i.test(text);
}

/**
 * @param {Declared} declared
 * @returns {{ text: string, index: number }[]} The components of its value a card does not own: a radius of `border-radius`, a width of `border-width` or of the `border` shorthand.
 */
function fixedComponents({ property, value }) {
  const name = kebabProperty(property);
  const parts = splitTopLevel(value.replace(IMPORTANT, "").trim(), " ");
  if (name === "border-radius")
    return parts.length === 1 && isFixedRadius(parts[0].text) ? parts : [];
  if (name === "border-width")
    return parts.length === 1 && isFixedWidth(parts[0].text) ? parts : [];
  if (name === "border") return parts.filter(({ text }) => isFixedWidth(text));
  return [];
}

/**
 * @param {Declared} declared
 * @returns {boolean} Whether the declaration says the rule block draws a card: it reads the card's radius or border width.
 */
function readsCardVariable({ property, value }) {
  const name = kebabProperty(property);
  return (
    (name === "border-radius" && READS_RADIUS.test(value)) ||
    (name.startsWith("border") && READS_WIDTH.test(value))
  );
}

/**
 * @param {Declared} declared
 * @returns {boolean} Whether the declaration rounds every corner to a pill or a full radius.
 */
function isPill({ property, value }) {
  return (
    kebabProperty(property) === "border-radius" &&
    (isFullRadius(value.replace(IMPORTANT, "").trim()) ||
      /^var\(\s*--radius-pill\s*\)$/.test(value.replace(IMPORTANT, "").trim()))
  );
}

/**
 * @param {readonly Declared[]} block The declarations of one rule block.
 * @returns {boolean} Whether the block draws a card: it reads the card's variables, or paints the card surface and no control, and is no pill.
 */
function isCardBlock(block) {
  if (block.some(readsCardVariable)) return true;
  const surfaces = new Set(block.flatMap(surfacesOfDeclaration));
  return (
    surfaces.has("card") && !surfaces.has("control") && !block.some(isPill)
  );
}

/**
 * The same debt for the declarations of a style attribute, a `<style>` block or
 * a stylesheet: a `border-radius` or a border width of a rule block that paints
 * the card surface or reads a card variable, each reported on its value.
 *
 * @param {readonly Declared[]} declarations
 * @returns {Found[]} The debt of each fixed radius and width, by its index in `declarations`.
 */
export function cardFrameDeclarationDebts(declarations) {
  return blocksOf(declarations).flatMap((indices) => {
    if (!isCardBlock(indices.map((index) => declarations[index]))) return [];
    return indices.flatMap((index) => {
      const declared = declarations[index];
      const { property, value } = declared;
      const written = value.replace(IMPORTANT, "").trim();
      const isRadius = kebabProperty(property) === "border-radius";
      const replacement = `var(${isRadius ? RADIUS : WIDTH})`;
      return fixedComponents(declared).map(({ text, index: at }) => ({
        index,
        found: {
          rule: RULE,
          message: `Use ${replacement} instead of '${property}: ${value}': ${isRadius ? RADIUS_REASON : WIDTH_REASON}.`,
          replacement,
          within: { offset: value.indexOf(written) + at, length: text.length },
        },
      }));
    });
  });
}

/**
 * @param {readonly Applied[]} applies The classes of the `@apply` lines of a style attribute, a `<style>` block or a stylesheet.
 * @returns {Found[]} The debt of each fixed radius and border width class, by its index in `applies`, read with the other classes of its rule block.
 */
export function cardFrameApplyDebts(applies) {
  return blocksOf(applies).flatMap((indices) =>
    cardFrameDebts(indices.map((index) => applies[index].text)).map(
      ({ index, found }) => ({ index: indices[index], found }),
    ),
  );
}
