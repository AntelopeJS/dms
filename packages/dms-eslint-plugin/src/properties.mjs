/**
 * @typedef {"text" | "weight" | "leading" | "tracking" | "radius" | "shadow" | "spacing" | "colour" | "literal" | "exempt"} Scale
 * The scale a CSS property is measured on. `literal` flags only a colour
 * written as a hex or a function, the default of a property the table does not
 * list. `exempt` is measured on nothing.
 * @typedef {{ root: string, property: string, scale: Scale, theme: string }} Utility
 * A Tailwind utility root, the CSS property it sets, and the theme namespace
 * of the variables that hold its steps.
 */

/**
 * @param {string} root
 * @param {string} property
 * @param {Scale} scale
 * @param {string} theme
 * @returns {Utility} The utility.
 */
function utility(root, property, scale, theme) {
  return { root, property, scale, theme };
}

/** @type {readonly [root: string, property: string][]} */
const CORNER_UTILITIES = [
  ["tl", "border-top-left-radius"],
  ["tr", "border-top-right-radius"],
  ["br", "border-bottom-right-radius"],
  ["bl", "border-bottom-left-radius"],
  ["ss", "border-start-start-radius"],
  ["se", "border-start-end-radius"],
  ["es", "border-end-start-radius"],
  ["ee", "border-end-end-radius"],
  ["t", "border-top-left-radius"],
  ["r", "border-top-right-radius"],
  ["b", "border-bottom-right-radius"],
  ["l", "border-bottom-left-radius"],
  ["s", "border-start-start-radius"],
  ["e", "border-end-end-radius"],
];

/** @type {readonly [root: string, property: string][]} */
const SPACING_UTILITIES = [
  ["p", "padding"],
  ["px", "padding-inline"],
  ["py", "padding-block"],
  ["pt", "padding-top"],
  ["pr", "padding-right"],
  ["pb", "padding-bottom"],
  ["pl", "padding-left"],
  ["ps", "padding-inline-start"],
  ["pe", "padding-inline-end"],
  ["m", "margin"],
  ["mx", "margin-inline"],
  ["my", "margin-block"],
  ["mt", "margin-top"],
  ["mr", "margin-right"],
  ["mb", "margin-bottom"],
  ["ml", "margin-left"],
  ["ms", "margin-inline-start"],
  ["me", "margin-inline-end"],
  ["gap", "gap"],
  ["gap-x", "column-gap"],
  ["gap-y", "row-gap"],
  ["space-x", "margin-inline-start"],
  ["space-y", "margin-block-start"],
  ["w", "width"],
  ["h", "height"],
  ["size", "width"],
  ["min-w", "min-width"],
  ["min-h", "min-height"],
  ["max-w", "max-width"],
  ["max-h", "max-height"],
  ["inset", "inset"],
  ["inset-x", "inset-inline"],
  ["inset-y", "inset-block"],
  ["top", "top"],
  ["right", "right"],
  ["bottom", "bottom"],
  ["left", "left"],
  ["start", "inset-inline-start"],
  ["end", "inset-inline-end"],
];

/** @type {readonly Utility[]} */
const UTILITIES = [
  utility("text", "font-size", "text", "text"),
  utility("font", "font-weight", "weight", "font-weight"),
  utility("leading", "line-height", "leading", "leading"),
  utility("tracking", "letter-spacing", "tracking", "tracking"),
  utility("rounded", "border-radius", "radius", "radius"),
  ...CORNER_UTILITIES.map(([corner, property]) =>
    utility(`rounded-${corner}`, property, "radius", "radius"),
  ),
  utility("shadow", "box-shadow", "shadow", "shadow"),
  utility("inset-shadow", "box-shadow", "shadow", "inset-shadow"),
  utility("drop-shadow", "drop-shadow", "shadow", "drop-shadow"),
  utility("text-shadow", "text-shadow", "shadow", "text-shadow"),
  ...SPACING_UTILITIES.map(([root, property]) =>
    utility(root, property, "spacing", "spacing"),
  ),
];

const SIDES = ["top", "right", "bottom", "left"];
const LOGICAL = [
  "block",
  "inline",
  "block-start",
  "block-end",
  "inline-start",
  "inline-end",
];

/** The CSS properties that carry a colour, besides those a utility sets. */
const COLOUR_PROPERTIES = [
  "color",
  "background",
  "background-color",
  "background-image",
  "border",
  "border-color",
  ...[...SIDES, ...LOGICAL].flatMap((side) => [
    `border-${side}`,
    `border-${side}-color`,
  ]),
  "outline",
  "outline-color",
  "fill",
  "stroke",
  "bgcolor",
  "stop-color",
  "flood-color",
  "lighting-color",
  "text-decoration",
  "text-decoration-color",
  "text-emphasis",
  "text-emphasis-color",
  "column-rule",
  "column-rule-color",
  "caret-color",
  "accent-color",
  "scrollbar-color",
  "-webkit-text-fill-color",
  "-webkit-text-stroke",
  "-webkit-text-stroke-color",
  "-webkit-tap-highlight-color",
];

/** A mask paints alpha only, so its colour is no design colour. */
const MASK = /^(?:-webkit-)?mask(?:-|$)/;
const VENDOR = /^(?:webkit|moz|ms|o)-/;

/** @type {Map<string, Scale>} */
const SCALE_OF_PROPERTY = new Map();
for (const { property, scale } of UTILITIES)
  SCALE_OF_PROPERTY.set(property, scale);
for (const property of COLOUR_PROPERTIES)
  SCALE_OF_PROPERTY.set(property, "colour");

/** @type {Map<string, Utility>} */
const UTILITY_OF_ROOT = new Map(
  UTILITIES.map((utility) => [utility.root, utility]),
);

/** @type {Map<string, Utility>} */
const UTILITY_OF_PROPERTY = new Map();
for (const utility of UTILITIES)
  if (!UTILITY_OF_PROPERTY.has(utility.property))
    UTILITY_OF_PROPERTY.set(utility.property, utility);

/**
 * @param {string} property A CSS property written in CSS (`font-size`, `FONT-SIZE`, `-webkit-mask-image`) or in a script (`fontSize`, `WebkitMaskImage`).
 * @returns {string} The property in lower-case kebab form, a custom property as written. CSS property names are ASCII case-insensitive and a script name is camelCase, so a name that holds a dash or no lower-case letter is lower-cased, and any other is split at its capitals.
 */
export function kebabProperty(property) {
  if (property.startsWith("--")) return property;
  if (property.includes("-") || !/[a-z]/.test(property))
    return property.toLowerCase();
  const kebab = property.replace(
    /[A-Z]/g,
    (letter) => `-${letter.toLowerCase()}`,
  );
  if (!kebab.startsWith("-")) return VENDOR.test(kebab) ? `-${kebab}` : kebab;
  return VENDOR.test(kebab.slice(1)) ? kebab : kebab.slice(1);
}

/**
 * @param {string} property
 * @returns {Scale} The scale `property` is measured on.
 */
export function scaleOfProperty(property) {
  const name = kebabProperty(property);
  if (MASK.test(name)) return "exempt";
  return SCALE_OF_PROPERTY.get(name) ?? "literal";
}

/**
 * @param {string} property
 * @returns {boolean} Whether `property` is a mask, whose colour is alpha only.
 */
export function isMaskProperty(property) {
  return scaleOfProperty(property) === "exempt";
}

/**
 * @param {string} property
 * @returns {Utility | undefined} The utility whose steps `property` takes.
 */
export function utilityOfProperty(property) {
  return UTILITY_OF_PROPERTY.get(kebabProperty(property));
}

/**
 * @param {string} root
 * @returns {Utility | undefined} The utility `root` names.
 */
export function utilityOfRoot(root) {
  return UTILITY_OF_ROOT.get(root);
}
