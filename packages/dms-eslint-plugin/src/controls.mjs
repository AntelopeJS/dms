import { either } from "./values.mjs";
import { ATOM_CONTROLS, CONTROL_ATOMS, INPUT_ATOMS } from "./vocabulary.mjs";

/**
 * @typedef {import("./debt.mjs").Debt} Debt
 */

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
  return {
    rule: "no-raw-control",
    message: `Use <${atom}> instead of a raw <${element}>${alternative}: controls come from the design system's atoms.`,
  };
}
