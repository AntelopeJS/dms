/**
 * @typedef {{ readonly classes: readonly string[], readonly parent?: Element }} Element
 * @typedef {{ readonly root: boolean, readonly classes: readonly string[] }} Compound
 * @typedef {{ readonly layer: number, readonly order: number, readonly selectors: readonly Compound[][], readonly declarations: ReadonlyMap<string, string> }} Rule
 */

const LAYERS = ["theme", "dms"];

/**
 * @param {string} text
 * @returns {Compound}
 */
const compound = (text) => ({
  root: text.startsWith(":root"),
  classes: text
    .replace(/^:root/u, "")
    .split(".")
    .filter((name) => name !== ""),
});

/**
 * @param {string} css
 * @returns {Rule[]}
 */
const rulesOf = (css) =>
  [...css.matchAll(/@layer (\w+) \{\n([\s\S]*?)\n\}\n/gu)]
    .flatMap(([, layer, body]) =>
      [...(body ?? "").matchAll(/ {2}([^\n{]+) \{\n([\s\S]*?)\n {2}\}/gu)].map(
        ([, selector, lines]) => ({
          layer: LAYERS.indexOf(layer ?? ""),
          order: 0,
          selectors: (selector ?? "")
            .split(", ")
            .filter((list) => list !== ":host")
            .map((list) => list.split(" ").map(compound)),
          declarations: new Map(
            (lines ?? "").split("\n").map((line) => {
              const [name, ...value] = line.trim().slice(0, -1).split(": ");
              return [name ?? "", value.join(": ")];
            }),
          ),
        }),
      ),
    )
    .map((rule, order) => ({ ...rule, order }));

/**
 * @param {Compound} part
 * @param {Element} element
 */
const matchesCompound = (part, element) =>
  (!part.root || element.parent === undefined) &&
  part.classes.every((name) => element.classes.includes(name));

/**
 * @param {readonly Compound[]} selector
 * @param {Element} element
 * @returns {boolean}
 */
const matches = (selector, element) => {
  const last = selector.at(-1);
  if (last === undefined || !matchesCompound(last, element)) return false;
  const ancestors = selector.slice(0, -1);
  if (ancestors.length === 0) return true;
  for (let up = element.parent; up !== undefined; up = up.parent) {
    if (matches(ancestors, up)) return true;
  }
  return false;
};

/**
 * @param {readonly Compound[]} selector
 */
const specificity = (selector) =>
  selector.reduce(
    (total, part) => total + part.classes.length + (part.root ? 1 : 0),
    0,
  );

/**
 * The value of `variable` on `element` as a browser cascades the compiled CSS:
 * among the rules that match the element and declare the variable, the later
 * layer wins, then the higher specificity, then the later rule; an element no
 * such rule matches inherits the value of its parent.
 * @param {readonly Rule[]} rules
 * @param {string} variable
 * @param {Element} element
 * @returns {string | undefined}
 */
const valueOn = (rules, variable, element) => {
  const winner = rules
    .filter((rule) => rule.declarations.has(variable))
    .flatMap((rule) => {
      const matching = rule.selectors.filter((selector) =>
        matches(selector, element),
      );
      return matching.length === 0
        ? []
        : [{ rule, weight: Math.max(...matching.map(specificity)) }];
    })
    .sort(
      (left, right) =>
        left.rule.layer - right.rule.layer ||
        left.weight - right.weight ||
        left.rule.order - right.rule.order,
    )
    .at(-1);
  if (winner !== undefined) return winner.rule.declarations.get(variable);
  return element.parent === undefined
    ? undefined
    : valueOn(rules, variable, element.parent);
};

const INCREASED = "dms-increase-contrast";

/** @type {Readonly<Record<string, Element>>} */
const CONTEXTS = {
  light: { classes: [] },
  dark: { classes: ["dark"] },
  "light, increased contrast": { classes: [INCREASED] },
  "dark, increased contrast": { classes: [INCREASED, "dark"] },
  "a .dark part of a light page": {
    classes: ["dark"],
    parent: { classes: [] },
  },
  "a .dark part of an increased-contrast page": {
    classes: ["dark"],
    parent: { classes: [INCREASED] },
  },
};

/**
 * The value of `variable` in each context the DMS toggles, the classes on the
 * root element or `.dark` on a part of the page.
 * @param {string} css
 * @param {string} variable
 * @returns {Record<string, string | undefined>}
 */
export const contextValues = (css, variable) => {
  const rules = rulesOf(css);
  return Object.fromEntries(
    Object.entries(CONTEXTS).map(([context, element]) => [
      context,
      valueOn(rules, variable, element),
    ]),
  );
};
