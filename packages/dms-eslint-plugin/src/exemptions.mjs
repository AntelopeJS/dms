import { basename } from "node:path";

/**
 * @typedef {import("./template-types.mjs").Spanned} Spanned
 * @typedef {{ name: string, rawName: string, startTag: Pick<import("./template-types.mjs").TemplateElement["startTag"], "attributes"> }} Element
 */

const AVATAR = /avatar/i;
const CODE_ELEMENTS = new Set(["code", "pre", "kbd", "samp"]);

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>} Whether `value` is an object.
 */
export function isRecord(value) {
  return typeof value === "object" && value !== null;
}

/**
 * @param {unknown} value
 * @returns {value is string} Whether `value` is a string.
 */
export function isString(value) {
  return typeof value === "string";
}

/**
 * @param {unknown} node
 * @returns {Generator<Record<string, unknown>>} `node` and each ancestor above it.
 */
export function* ancestry(node) {
  for (let step = node; isRecord(step); step = step.parent) yield step;
}

/**
 * @param {Record<string, unknown>} property An object property.
 * @returns {string | undefined} The name its key writes.
 */
export function propertyName({ key }) {
  if (!isRecord(key)) return undefined;
  if (key.type === "Identifier" && isString(key.name)) return key.name;
  return key.type === "Literal" && isString(key.value) ? key.value : undefined;
}

/**
 * @param {unknown} value
 * @returns {value is Element} Whether `value` is a template element.
 */
function isElement(value) {
  return (
    isRecord(value) &&
    isString(value.name) &&
    isString(value.rawName) &&
    isRecord(value.startTag) &&
    Array.isArray(value.startTag.attributes)
  );
}

/**
 * @param {unknown} node
 * @returns {Element | undefined} The template element whose start tag holds `node`, when `node` sits in one of its attributes.
 */
export function elementOfAttribute(node) {
  for (const step of ancestry(node))
    if (step.type === "VStartTag")
      return isElement(step.parent) ? step.parent : undefined;
  return undefined;
}

/**
 * @param {string} filename
 * @param {Spanned} node
 * @returns {boolean} Whether `node` is part of an avatar, which keeps a true circle: its file name, the tag of the element whose attribute holds it, or a key of an object property above it names an avatar.
 */
export function isAvatar(filename, node) {
  if (AVATAR.test(basename(filename))) return true;
  if (AVATAR.test(elementOfAttribute(node)?.rawName ?? "")) return true;
  for (const step of ancestry(node))
    if (step.type === "Property" && AVATAR.test(propertyName(step) ?? ""))
      return true;
  return false;
}

/**
 * @param {Spanned} node
 * @returns {boolean} Whether `node` is a part of a template literal that an expression precedes, so its first word may be the end of a longer one.
 */
export function followsExpression(node) {
  const [, parent] = ancestry(node);
  return (
    parent !== undefined &&
    Array.isArray(parent.quasis) &&
    parent.quasis.indexOf(node) > 0
  );
}

/**
 * @param {Spanned} node
 * @returns {boolean} Whether `node` sits in an attribute of a `code`, `pre`, `kbd` or `samp` element, whose mono font Tailwind's preflight already sets.
 */
export function isCodeContent(node) {
  const element = elementOfAttribute(node);
  return (
    element !== undefined &&
    element.rawName === element.name &&
    CODE_ELEMENTS.has(element.name)
  );
}
