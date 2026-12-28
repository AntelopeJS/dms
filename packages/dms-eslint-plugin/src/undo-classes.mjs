import { TEXT_STEPS_BY_USE } from "./vocabulary.mjs";

/**
 * @typedef {object} UndoClass
 * A class that undoes a size a variant of the component forces.
 * @property {RegExp} token Matches the whole class token that undoes it. A `step` group names a text step.
 * @property {string} [unlessProp] A prop whose presence gives the class work to do.
 * @property {{ pattern: RegExp, unknown: RegExp, fallback: string }} [base] When set, the class does nothing only when its `step` equals the text size the class list sets with a bare `pattern` class, or `fallback` when it sets none. A class that `unknown` matches sets a size the rule cannot read, or one a smaller breakpoint or a state gives and the class ends, so no class is reported.
 * @property {(step: string) => string} why Why the class does nothing, after the variant, as `only … force …`.
 * @typedef {object} UndoCase
 * A component whose variant or size forces nothing to undo.
 * @property {string} component The component's name in PascalCase.
 * @property {"a" | "an"} article The article before the variant in a message.
 * @property {string} prop The prop that picks the variant or the size.
 * @property {string} default What the prop is when the element sets none.
 * @property {readonly string[]} inert The values of `prop` that force nothing, in the order a message lists them.
 * @property {readonly UndoClass[]} undoes
 */

const TEXT_STEP = TEXT_STEPS_BY_USE.map(([name]) =>
  name.slice("text-".length),
).join("|");
const BUTTON_WHY =
  "only solid, outline, soft and subtle buttons force a height, a square width and a press scale";

/**
 * Where a variant or a size forces nothing, a class that undoes what it would
 * force does nothing either. A class with a prefix, such as `sm:w-auto`, can
 * undo the element's own class, so only the bare ones are listed.
 *
 * @type {readonly UndoCase[]}
 */
const UNDO_CASES = [
  {
    component: "UButton",
    article: "a",
    prop: "variant",
    default: "solid",
    inert: ["ghost", "link"],
    undoes: [
      { token: /^h-auto$/, why: () => BUTTON_WHY },
      { token: /^w-auto$/, unlessProp: "block", why: () => BUTTON_WHY },
      { token: /^active:scale-100$/, why: () => BUTTON_WHY },
    ],
  },
  {
    component: "UInput",
    article: "an",
    prop: "size",
    default: "md",
    inert: ["xs"],
    undoes: [
      {
        token: new RegExp(`^md:text-(?<step>${TEXT_STEP})(?:/\\S+)?$`),
        base: {
          pattern: new RegExp(`^text-(?<step>${TEXT_STEP})(?:/\\S+)?$`),
          unknown: new RegExp(
            `^(?!(?:md|lg|xl|2xl):)(?:\\S+:)?text-(?:[[(]|(?:${TEXT_STEP})(?:/\\S+)?$)`,
          ),
          fallback: "xs",
        },
        why: (step) =>
          `the compact input keeps one text size on every breakpoint, so text-${step} already sets it`,
      },
    ],
  },
];

/**
 * @param {string} component
 * @returns {string} The name `component` takes in a template written in kebab case.
 */
function kebab(component) {
  return component.replace(/\B[A-Z]/g, (letter) => `-${letter}`).toLowerCase();
}

/**
 * @param {string} rawName The name of an element as the template writes it.
 * @returns {UndoCase | undefined} The case of the component `rawName` names.
 */
export function undoCaseOf(rawName) {
  return UNDO_CASES.find(
    ({ component }) => rawName === component || rawName === kebab(component),
  );
}

/**
 * @typedef {{ text: string, certain: boolean }} ClassToken
 * @typedef {{ tokens: readonly ClassToken[], complete: boolean }} ClassList The class tokens of an element, and whether they are all it can have.
 */

/**
 * @param {NonNullable<UndoClass["base"]>} base
 * @param {ClassList} list
 * @returns {string | undefined} The text step the class list sets, or undefined when the list sets a size the rule cannot settle.
 */
function baseOf(base, { tokens, complete }) {
  if (!complete) return undefined;
  /** @type {Set<string>} */
  const steps = new Set();
  for (const { text, certain } of tokens) {
    const step = base.pattern.exec(text)?.groups?.step;
    if (step !== undefined) {
      if (!certain) return undefined;
      steps.add(step);
    } else if (base.unknown.test(text)) return undefined;
  }
  if (steps.size > 1) return undefined;
  return steps.values().next().value ?? base.fallback;
}

/**
 * @param {UndoClass} undoClass
 * @param {string} token
 * @param {ClassList} list The class list the token is in.
 * @param {ReadonlySet<string>} props The props the element sets.
 * @returns {string | undefined} Why `token` does nothing, when it undoes `undoClass`.
 */
export function whyUndoes(undoClass, token, list, props) {
  const match = undoClass.token.exec(token);
  if (!match) return undefined;
  const step = match.groups?.step ?? "";
  if (undoClass.unlessProp !== undefined && props.has(undoClass.unlessProp))
    return undefined;
  if (undoClass.base && baseOf(undoClass.base, list) !== step) return undefined;
  return undoClass.why(step);
}
