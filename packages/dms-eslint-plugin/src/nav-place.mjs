import {
  ancestry,
  elementOfAttribute,
  isRecord,
  isString,
  propertyName,
} from "./exemptions.mjs";

/**
 * @typedef {Record<string, unknown>} Node
 * @typedef {{ navigation: boolean, sidebar: boolean }} FileKind Whether the file draws the menu or the sidebar (`components/navigation/`, or a name that holds `Sidebar`), and whether its name is the sidebar's.
 * @typedef {{ variants: boolean, branch: boolean, root: boolean }} Place What a string sits in: where a colour behind an active-state variant is the menu's, the active branch of a navigation theme, and the root slot of the sidebar.
 */

const SIDEBAR_ELEMENT = /^(?:UDashboardSidebar|u-dashboard-sidebar)$/;
const SIDEBAR_MARKER = "data-dms-persistent-sidebar";
const NAVIGATION_KEY = /^(?:navigationMenu|dashboardSidebar)$/;
const NAVIGATION_NAME =
  /^(?:NAVIGATION_MENU(?:_|$)|navigationMenu|dashboardSidebar)/;
const ACTIVE_KEY = /^(?:active|isActive)$/;

/** @type {Place} */
export const NOWHERE = { variants: false, branch: false, root: false };

/**
 * @param {import("./exemptions.mjs").Element} element
 * @returns {boolean} Whether `element` is the sidebar: a `UDashboardSidebar` or an element marked as the persistent one.
 */
export function isSidebarElement({ rawName, startTag }) {
  return (
    SIDEBAR_ELEMENT.test(rawName) ||
    startTag.attributes.some((attribute) =>
      attribute.directive
        ? attribute.key.argument?.name === SIDEBAR_MARKER
        : attribute.key.name === SIDEBAR_MARKER,
    )
  );
}

/**
 * @param {unknown} node
 * @returns {boolean} Whether `node` is the literal `true`.
 */
function isTrue(node) {
  return isRecord(node) && node.type === "Literal" && node.value === true;
}

/**
 * @param {Node} node
 * @returns {Node | undefined} The parent of `node`.
 */
function parentOf(node) {
  return isRecord(node.parent) ? node.parent : undefined;
}

/**
 * @param {Node} object An object expression.
 * @returns {Node[]} Its members.
 */
function membersOf(object) {
  const { properties } = object;
  return Array.isArray(properties) ? properties.filter(isRecord) : [];
}

/**
 * @param {Node} object An object expression.
 * @param {string} name
 * @returns {unknown} The value of its property `name`.
 */
function valueOf(object, name) {
  return membersOf(object).find((member) => propertyName(member) === name)
    ?.value;
}

/**
 * @param {Node} object A compound variant.
 * @returns {boolean} Whether it is a `variant: "link"` one: the tab strip of a record's sub-navigation, which marks its active tab with an underline of its own.
 */
function isTabStrip(object) {
  const variant = valueOf(object, "variant");
  return isRecord(variant) && variant.value === "link";
}

/**
 * @param {Node} object An object expression.
 * @returns {boolean} Whether it is a compound variant of an active item: `active: true`.
 */
function isActiveCompound(object) {
  return membersOf(object).some(
    (member) =>
      ACTIVE_KEY.test(propertyName(member) ?? "") && isTrue(member.value),
  );
}

/**
 * @param {Node} property A property.
 * @returns {boolean} Whether it is `true` under an `active` key: the branch of `variants.active` an active item takes.
 */
function isTrueBranch(property) {
  if (propertyName(property) !== "true" && !isTrue(property.key)) return false;
  const object = parentOf(property);
  const owner = object && parentOf(object);
  return (
    owner?.type === "Property" && ACTIVE_KEY.test(propertyName(owner) ?? "")
  );
}

/**
 * @param {unknown} node A string of a script.
 * @returns {boolean} Whether `node` is in the active branch of a theme: a `class` of an `active: true` compound variant, or the `true` of `variants.active`. A tab strip's compound is not.
 */
function inActiveBranch(node) {
  let viaClass = false;
  for (const step of ancestry(node)) {
    if (step.type === "Property") {
      const name = propertyName(step);
      viaClass ||= name === "class" || name === "className";
      if (isTrueBranch(step)) return true;
    } else if (
      viaClass &&
      step.type === "ObjectExpression" &&
      isActiveCompound(step) &&
      !isTabStrip(step)
    )
      return true;
  }
  return false;
}

/**
 * @param {unknown} node A string of a script.
 * @returns {{ keys: string[], declared: string[], tv: boolean }} The names of the properties above `node`, the names of the constants it sits in, and whether a `tv()` call holds it.
 */
function namesAbove(node) {
  /** @type {string[]} */
  const keys = [];
  /** @type {string[]} */
  const declared = [];
  let tv = false;
  for (const step of ancestry(node)) {
    if (step.type === "Property") {
      const name = propertyName(step);
      if (name !== undefined) keys.push(name);
    } else if (step.type === "VariableDeclarator") {
      if (isRecord(step.id) && isString(step.id.name))
        declared.push(step.id.name);
    } else if (step.type === "CallExpression")
      tv ||= isRecord(step.callee) && step.callee.name === "tv";
  }
  return { keys, declared, tv };
}

/**
 * @param {unknown} node A string literal or a template element of a script.
 * @param {FileKind} file
 * @returns {Place} Where `node` sits. A theme is the navigation menu's or the sidebar's by a key above it (`navigationMenu`, `dashboardSidebar`) or by the name of its constant (`NAVIGATION_MENU_*`, `dashboardSidebar…`); a `tv()` of a navigation file is one too, and any string of a navigation file may hold a class behind an active-state variant. A `root` slot in a sidebar file is the sidebar's, unless the attribute of another element holds it.
 */
export function placeOf(node, file) {
  const { keys, declared, tv } = namesAbove(node);
  const named =
    keys.some((key) => NAVIGATION_KEY.test(key)) ||
    declared.some((name) => NAVIGATION_NAME.test(name));
  const element = elementOfAttribute(node);
  const ofSidebar =
    keys.includes("dashboardSidebar") ||
    declared.some((name) => name.startsWith("dashboardSidebar"));
  return {
    variants: named || file.navigation,
    branch: (named || (file.navigation && tv)) && inActiveBranch(node),
    root:
      keys.includes("root") &&
      (ofSidebar || (file.sidebar && (!element || isSidebarElement(element)))),
  };
}
