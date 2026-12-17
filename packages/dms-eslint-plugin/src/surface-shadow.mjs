import { partsOf } from "./class-tokens.mjs";
import { kebabProperty } from "./properties.mjs";
import { IMPORTANT } from "./subjects.mjs";
import { either } from "./values.mjs";

/**
 * @typedef {import("./debt.mjs").Debt} Debt
 * @typedef {import("./subjects.mjs").ClassParts} ClassParts
 * @typedef {"card" | "control"} Surface
 * @typedef {{ property: string, value: string, block?: number }} Declared
 * @typedef {{ text: string, block?: number }} Applied
 * @typedef {{ index: number, found: Debt }} Found
 * @typedef {{ fix: string, reason: string } | { choices: string[], reason: string }} Verdict
 */

const RULE = "no-fixed-surface-shadow";
const POP = "--dms-shadow-pop";
const TILE = "--dms-control-shadow-tile";

/**
 * The surfaces a design system themes, each with the marks that say a string
 * or a rule block draws it and the variable of its shadow.
 *
 * @type {readonly { surface: Surface, shadow: string, classes: readonly string[], declarations: readonly { properties: readonly string[], reads: string }[] }[]}
 */
const SURFACES = [
  {
    surface: "card",
    shadow: "--dms-card-shadow",
    classes: [
      "bg-(--dms-surface-card)",
      "dms-card",
      "rounded-(--dms-radius-card)",
    ],
    declarations: [
      {
        properties: ["background", "background-color"],
        reads: "--dms-surface-card",
      },
    ],
  },
  {
    surface: "control",
    shadow: "--dms-control-shadow",
    classes: [
      "bg-(--dms-bg-field)",
      "border-accented",
      "ring-accented",
      "ring-(--ui-border-accented)",
      "border-(--ui-border-accented)",
    ],
    declarations: [
      {
        properties: ["background", "background-color"],
        reads: "--dms-bg-field",
      },
      {
        properties: ["border", "border-color"],
        reads: "--ui-border-accented",
      },
    ],
  },
];

const STEP = "2xs|xs|sm|md|lg|xl|2xl";
const SHADOW_CLASS = new RegExp(
  `^shadow(?:-(${STEP})|-\\(--shadow(?:-(${STEP}))?\\))?$`,
);
const SHADOW_VALUE = new RegExp(
  `^var\\(\\s*--shadow(?:-(${STEP}))?\\s*\\)$|^var\\(\\s*(--dms-shadow-card)\\s*\\)$`,
);
const RESTING = new Set(["", "2xs", "xs", "sm", "card"]);
/** @type {Map<string, Surface>} */
const SURFACE_OF_CLASS = new Map();
/** @type {Record<Surface, string>} */
const SHADOW_OF = { card: "", control: "" };
for (const { surface, shadow, classes } of SURFACES) {
  SHADOW_OF[surface] = shadow;
  for (const utility of classes) SURFACE_OF_CLASS.set(utility, surface);
}

/**
 * @param {ReadonlySet<Surface>} surfaces The surfaces a string or a block marks.
 * @param {string} step The step of the fixed shadow: its name, `` for the plain one, or `card` for `--dms-shadow-card`.
 * @returns {{ fix: Surface } | { choices: string[], reason: string }} What the shadow becomes, or the variables to choose from.
 */
function verdictOf(surfaces, step) {
  if (surfaces.size > 1)
    return {
      choices: [SHADOW_OF.card, SHADOW_OF.control],
      reason:
        "this string marks a card and a control: split them, each takes the shadow of its own surface",
    };
  if (surfaces.has("card")) {
    return RESTING.has(step)
      ? { fix: "card" }
      : {
          choices: [SHADOW_OF.card, POP],
          reason:
            "an elevation step ignores the design: a card takes the shadow of its surface atom, a surface that floats the pop shadow",
        };
  }
  if (step === "xs") return { fix: "control" };
  return RESTING.has(step)
    ? {
        choices: [SHADOW_OF.control, TILE],
        reason:
          "a control takes the shadow of its surface atom, the active tile of a switch or a tab the tile shadow",
      }
    : {
        choices: [SHADOW_OF.control, POP],
        reason:
          "an elevation step ignores the design: a control takes the shadow of its surface atom, a surface that floats the pop shadow",
      };
}

/**
 * @param {string} fixed What the debt quotes.
 * @param {ReturnType<typeof verdictOf>} verdict
 * @param {(variable: string) => string} write Spells a variable the way the debt's place does.
 * @param {(variable: string) => string} fixWith The fix of a surface, from its variable.
 * @returns {Debt} The debt of a fixed shadow.
 */
function debtOf(fixed, verdict, write, fixWith) {
  if ("fix" in verdict) {
    const replacement = fixWith(SHADOW_OF[verdict.fix]);
    return {
      rule: RULE,
      message: `Use ${replacement} instead of '${fixed}': a ${verdict.fix} takes the shadow of its surface atom, which the design themes.`,
      replacement,
    };
  }
  return {
    rule: RULE,
    message: `Use ${either(verdict.choices.map(write))} instead of '${fixed}': ${verdict.reason}.`,
  };
}

/**
 * @param {ClassParts} parts
 * @returns {Surface | undefined} The surface an unconditional class marks.
 */
function surfaceOfClass({ prefix, negative, utility }) {
  if (negative || (prefix !== "" && prefix !== "!")) return undefined;
  return SURFACE_OF_CLASS.get(utility);
}

/**
 * @param {ClassParts} parts
 * @returns {string | undefined} The step of a fixed shadow class, or undefined for any other class.
 */
function stepOfClass({ negative, utility }) {
  if (negative) return undefined;
  if (utility === "shadow-(--dms-shadow-card)") return "card";
  const match = SHADOW_CLASS.exec(utility);
  return match ? (match[1] ?? match[2] ?? "") : undefined;
}

/**
 * A fixed shadow step on a string that marks a card or a control draws the
 * same shadow under every design: the classes of one string that write it,
 * each reported on its class.
 *
 * @param {readonly string[]} tokens The classes of one string, in order; an empty one is no class.
 * @returns {Found[]} The debt of each fixed shadow class, by its index in `tokens`.
 */
export function surfaceShadowDebts(tokens) {
  const read = tokens.map((token) => ({ token, parts: partsOf(token) }));
  const surfaces = new Set(
    read.flatMap(({ parts }) => surfaceOfClass(parts) ?? []),
  );
  if (!surfaces.size) return [];
  return read.flatMap(({ token, parts }, index) => {
    const step = stepOfClass(parts);
    if (step === undefined) return [];
    const { prefix, suffix } = parts;
    /** @param {string} variable */
    const spelled = (variable) => `${prefix}shadow-(${variable})${suffix}`;
    return [
      {
        index,
        found: debtOf(token, verdictOf(surfaces, step), spelled, spelled),
      },
    ];
  });
}

/**
 * @param {Declared} declared
 * @returns {Surface[]} The surfaces a declaration marks: a background that reads the card surface or the field background, a border that reads the accented border.
 */
function surfacesOfDeclaration({ property, value }) {
  const name = kebabProperty(property);
  return SURFACES.flatMap(({ surface, declarations }) =>
    declarations.some(
      ({ properties, reads }) =>
        properties.includes(name) &&
        new RegExp(`var\\(\\s*${reads}\\s*[,)]`).test(value),
    )
      ? [surface]
      : [],
  );
}

/**
 * @template {{ block?: number }} Item
 * @param {readonly Item[]} items
 * @returns {number[][]} The indices of `items`, one list for each rule block.
 */
function blocksOf(items) {
  /** @type {Map<number | undefined, number[]>} */
  const blocks = new Map();
  items.forEach(({ block }, index) => {
    const indices = blocks.get(block);
    if (indices) indices.push(index);
    else blocks.set(block, [index]);
  });
  return [...blocks.values()];
}

/**
 * The same debt for the declarations of a style attribute, a `<style>` block or
 * a stylesheet: a `box-shadow` of a fixed step in the rule block of a
 * declaration that marks a card or a control, each reported on its value.
 *
 * @param {readonly Declared[]} declarations
 * @returns {Found[]} The debt of each fixed `box-shadow`, by its index in `declarations`.
 */
export function surfaceShadowDeclarationDebts(declarations) {
  return blocksOf(declarations).flatMap((indices) => {
    const surfaces = new Set(
      indices.flatMap((index) => surfacesOfDeclaration(declarations[index])),
    );
    if (!surfaces.size) return [];
    return indices.flatMap((index) => {
      const { property, value } = declarations[index];
      if (kebabProperty(property) !== "box-shadow") return [];
      const written = value.replace(IMPORTANT, "").trim();
      const match = SHADOW_VALUE.exec(written);
      if (!match) return [];
      const step = match[2] ? "card" : (match[1] ?? "");
      return [
        {
          index,
          found: {
            ...debtOf(
              `${property}: ${value}`,
              verdictOf(surfaces, step),
              (variable) => `var(${variable})`,
              (variable) => `var(${variable})`,
            ),
            within: { offset: value.indexOf(written), length: written.length },
          },
        },
      ];
    });
  });
}

/**
 * @param {readonly Applied[]} applies The classes of the `@apply` lines of a style attribute, a `<style>` block or a stylesheet.
 * @returns {Found[]} The debt of each fixed shadow class, by its index in `applies`, read with the other classes of its rule block.
 */
export function surfaceShadowApplyDebts(applies) {
  return blocksOf(applies).flatMap((indices) =>
    surfaceShadowDebts(indices.map((index) => applies[index].text)).map(
      ({ index, found }) => ({ index: indices[index], found }),
    ),
  );
}
