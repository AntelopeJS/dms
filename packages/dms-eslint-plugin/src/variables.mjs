import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { DESIGN_VARIABLES } from "./design-variables.mjs";

const DECLARED =
  /(?<![\w-])(--[\w-]+)['"]?\s*:|['"`](--[\w-]+)['"`]|@property\s+(--[\w-]+)/g;
const SOURCE_FILE = /\.(?:css|vue|ts|mts|js|mjs)$/;
const SKIPPED_FOLDERS = new Set(["node_modules", ".nuxt", ".output", "dist"]);

/** @type {WeakMap<readonly string[], (name: string) => boolean>} */
const matchers = new WeakMap();

/** @type {WeakMap<object, ReadonlySet<string>>} */
const declaredByFile = new WeakMap();

/**
 * @param {unknown} value
 * @returns {value is string} Whether `value` is a string.
 */
function isString(value) {
  return typeof value === "string";
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>} Whether `value` is an object.
 */
function isRecord(value) {
  return typeof value === "object" && value !== null;
}

/**
 * @param {unknown} value
 * @returns {value is string[]} Whether `value` is a list of strings.
 */
function isStringList(value) {
  return Array.isArray(value) && value.every(isString);
}

/**
 * @param {unknown} settings The shared settings of a lint run.
 * @returns {readonly string[]} The names `settings.dms.variables` lists.
 */
export function variableSettings(settings) {
  const dms = isRecord(settings) ? settings.dms : undefined;
  const variables = isRecord(dms) ? dms.variables : undefined;
  return isStringList(variables) ? variables : [];
}

/**
 * @param {readonly string[]} listed Variable names, where a trailing `*` matches a prefix.
 * @returns {(name: string) => boolean} Whether a name is listed.
 */
function listMatcher(listed) {
  const names = new Set(listed.filter((entry) => !entry.endsWith("*")));
  const prefixes = listed
    .filter((entry) => entry.endsWith("*"))
    .map((entry) => entry.slice(0, -1));
  return (name) =>
    names.has(name) || prefixes.some((prefix) => name.startsWith(prefix));
}

const isDesignVariable = listMatcher(DESIGN_VARIABLES);

/**
 * @param {readonly string[]} listed The names of `settings.dms.variables`.
 * @returns {(name: string) => boolean} Whether a name is a variable of the design or of the settings.
 */
export function knownVariable(listed) {
  let matcher = matchers.get(listed);
  if (!matcher) {
    const fromSettings = listMatcher(listed);
    matcher = (name) => isDesignVariable(name) || fromSettings(name);
    matchers.set(listed, matcher);
  }
  return matcher;
}

/**
 * @param {string} text
 * @returns {string[]} The name of each custom property `text` declares, in order.
 */
function declaredNames(text) {
  return Array.from(
    text.matchAll(DECLARED),
    ([, key, quoted, registered]) => key ?? quoted ?? registered,
  );
}

/**
 * @param {object} file The source of a file, as a key.
 * @param {string} text
 * @returns {ReadonlySet<string>} The custom properties `text` declares, in a style, a `<style>` block, a stylesheet, an `@property` rule, a `[--x:…]` class or a `:style` key, or names in a string of its own, as `setProperty("--x", value)` does.
 */
export function declaredVariables(file, text) {
  let declared = declaredByFile.get(file);
  if (!declared) {
    declared = new Set(declaredNames(text));
    declaredByFile.set(file, declared);
  }
  return declared;
}

/**
 * The custom properties the sources under `folder` declare, for
 * `settings.dms.variables`: a variable one file of a layer declares and
 * another reads is known to both.
 *
 * @param {string} folder
 * @returns {string[]} The names, sorted, read from the `.css`, `.vue`, `.ts`, `.mts`, `.js` and `.mjs` files outside `node_modules`, `.nuxt`, `.output` and `dist`.
 */
export function variablesDeclaredIn(folder) {
  /** @type {Set<string>} */
  const names = new Set();
  /** @type {string[]} */
  const entries = readdirSync(folder, { recursive: true, encoding: "utf8" });
  for (const entry of entries) {
    if (
      !SOURCE_FILE.test(entry) ||
      entry.split(/[\\/]/).some((part) => SKIPPED_FOLDERS.has(part))
    )
      continue;
    const path = join(folder, entry);
    if (!statSync(path, { throwIfNoEntry: false })?.isFile()) continue;
    /** @type {string} */
    const text = readFileSync(path, "utf8");
    for (const name of declaredNames(text)) names.add(name);
  }
  return [...names].sort();
}
