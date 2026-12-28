import { partsOf } from "./class-tokens.mjs";
import { COLOUR_ROOT } from "./colour-debt.mjs";

/**
 * @typedef {import("./subjects.mjs").ClassParts} ClassParts
 */

const COLOUR_UTILITY = new RegExp(`^(${COLOUR_ROOT})-(.+)$`);
const COLOUR_NAME =
  /^(?:transparent|current|inherit|white|black|primary|secondary|success|info|warning|error|neutral|default|muted|elevated|accented|inverted|dimmed|toned|highlighted|media-overlay|on-media-overlay|data-\d+|brand-[a-z0-9-]+|[a-z]+-\d{2,3})$/;
const NOT_A_COLOUR_VALUE =
  /^(?:\(\s*(?:length|percentage|number|position|size|image|url|angle)\s*:|\[\s*(?:length|percentage|number|position|size|image|url|angle)\s*:|\[(?:calc|clamp|min|max)\(|\[-?[\d.]+[a-z%]*\](?:\/\S+)?$)/;
const NAV_VARIABLE =
  /--dms-(?:nav-active|nav-bar-active|sidebar-nav-active)-[a-z-]+/;
const SIDEBAR_BACKGROUND = "--dms-sidebar-bg";
const ACTIVE_STATE =
  /aria-\[?current|aria-current|router-link-(?:exact-)?active|data-active|data-\[active/;
/** A variant, or the part of one, that applies when a state does not hold: `not-data-active`, `:not(.active)` or the `[active=false]` of `data-[active=false]`. */
const NEGATED_STATE =
  /(?<![a-z])not-(?:[\w-]*\[[^\]]*\]|[\w-]+)|:not\([^)]*\)|\[[^\]]*=["']?false["']?\]/g;
const PROTECTED_VARIABLE =
  /--dms-(?:sidebar|nav-active|nav-bar-active|sidebar-nav-active)-[a-z0-9-]*/;
const PROTECTED_DECLARATION = new RegExp(
  `(${PROTECTED_VARIABLE.source})\\s*:`,
  "g",
);
const PROTECTED_NAME = new RegExp(`^${PROTECTED_VARIABLE.source}$`);

const NAVIGATION_FILE = /(?:^|[\\/])components[\\/]navigation[\\/]/;
const SIDEBAR_FILE = /Sidebar/;

const NAVIGATION_KEY = /^(?:navigationMenu|dashboardSidebar)$/;
const NAVIGATION_NAME =
  /^(?:NAVIGATION_MENU(?:_|$)|navigationMenu|dashboardSidebar)/;

const ACTIVE_KEY = /^(?:active|isActive)$/;

const ACTIVE_VARIABLES =
  "read the nav's --dms-nav-active-bg, -bg-hover, -text and -border (--dms-nav-bar-active-* in the horizontal bar), which a design system's nav.active and the sidebar's scheme set";

/**
 * @param {string} filename
 * @returns {boolean} Whether the file draws the navigation menu or the sidebar: it sits under `components/navigation/` or its name holds `Sidebar`.
 */
export function isNavigationFile(filename) {
  const name = filename.split(/[\\/]/).pop() ?? filename;
  return NAVIGATION_FILE.test(filename) || SIDEBAR_FILE.test(name);
}

/**
 * @param {string} filename
 * @returns {boolean} Whether the file is named for the sidebar, so each `root` slot it writes is the sidebar's own.
 */
export function isSidebarFile(filename) {
  return SIDEBAR_FILE.test(filename.split(/[\\/]/).pop() ?? filename);
}

/**
 * @param {string} key The key of a property.
 * @returns {boolean} Whether `key` names the navigation menu or the sidebar in a theme.
 */
export function isNavigationKey(key) {
  return NAVIGATION_KEY.test(key);
}

/**
 * @param {string} name The name a constant is declared by.
 * @returns {boolean} Whether `name` names the navigation menu or the sidebar: `NAVIGATION_MENU_*`, `navigationMenu…` or `dashboardSidebar…`.
 */
export function isNavigationName(name) {
  return NAVIGATION_NAME.test(name);
}

/**
 * @param {string} key
 * @returns {boolean} Whether `key` is where a theme says an item is active.
 */
export function isActiveKey(key) {
  return ACTIVE_KEY.test(key);
}

/**
 * @param {string} prefix The variants of a class, as `partsOf` cuts them.
 * @returns {boolean} Whether one of them applies to the current page's link.
 */
function hasActiveStateVariant(prefix) {
  return ACTIVE_STATE.test(prefix.replace(NEGATED_STATE, ""));
}

/**
 * @param {ClassParts} parts
 * @returns {{ root: string, value: string } | undefined} The colour utility `parts` is: its root, `bg` or `inset-ring`, and its value without the opacity, or undefined for a size, a width or any other utility.
 */
function colourUtility({ utility }) {
  const match = COLOUR_UTILITY.exec(utility);
  if (!match) return undefined;
  const [, root, rest] = match;
  if (NOT_A_COLOUR_VALUE.test(rest)) return undefined;
  if (rest.startsWith("[") || rest.startsWith("("))
    return { root, value: rest };
  const value = rest.replace(/\/.*$/, "");
  return COLOUR_NAME.test(value) ? { root, value } : undefined;
}

/**
 * @param {string} token A class.
 * @param {boolean} inActiveBranch Whether the class sits in the active branch of a navigation theme.
 * @returns {string | undefined} The message when the class colours the active menu item outside the nav variables: a colour utility behind a variant that applies to the current page's link, or one in an active branch.
 */
export function activeColourMessage(token, inActiveBranch) {
  const parts = partsOf(token);
  const colour = colourUtility(parts);
  if (!colour || NAV_VARIABLE.test(colour.value)) return undefined;
  if (!inActiveBranch && !hasActiveStateVariant(parts.prefix)) return undefined;
  return `'${token}' colours the active menu item outside its variables: ${ACTIVE_VARIABLES}.`;
}

/**
 * @param {string} token A class.
 * @returns {string | undefined} The message when the class sets a background in the sidebar's own: any background colour but `--dms-sidebar-bg`, which the `dms-sidebar` class paints.
 */
export function sidebarBackgroundMessage(token) {
  const colour = colourUtility(partsOf(token));
  if (colour?.root !== "bg" || colour.value.includes(SIDEBAR_BACKGROUND))
    return undefined;
  return `'${token}' sets the sidebar's own background: put the dms-sidebar class on it, which paints --dms-sidebar-bg, so a design system's dms.sidebar.bg sets it.`;
}

/**
 * @param {string} text A string of a file: a class list, a style or a stylesheet's text.
 * @returns {{ name: string, index: number }[]} Each protected variable the text declares: one followed by a colon, as `[--dms-sidebar-bg:red]`, `--dms-sidebar-bg: red` or `--dms-nav-active-bg:red`. A `var()` that reads one declares nothing.
 */
export function declaredVariables(text) {
  /** @type {{ name: string, index: number }[]} */
  const found = [];
  for (const match of text.matchAll(PROTECTED_DECLARATION))
    found.push({ name: match[1], index: match.index });
  return found;
}

/**
 * @param {string} name A property name.
 * @returns {boolean} Whether `name` is a protected variable.
 */
export function isProtectedVariable(name) {
  return PROTECTED_NAME.test(name);
}

/**
 * @param {string} name A protected variable.
 * @returns {string} The message for a component that declares it.
 */
export function declaredVariableMessage(name) {
  return `'${name}' is a variable of the design system: a component never declares it. Set it with a token of the design (dms.sidebar.*, or components.sidebar and components.nav), so every design system draws it.`;
}
