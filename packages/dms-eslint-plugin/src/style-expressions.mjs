import { isMaskProperty } from "./properties.mjs";

/**
 * The ESTree nodes a `:style` expression is made of, read from ESLint's own
 * types so that the plugin lists no type package.
 *
 * @typedef {Extract<import("eslint").AST.Program["body"][number], { type: "ExpressionStatement" }>["expression"]} Expression
 * @typedef {Extract<Expression, { type: "ObjectExpression" }>["properties"][number]} ObjectMember
 * @typedef {Extract<ObjectMember, { type: "Property" }>} PropertyNode
 * @typedef {Extract<Expression, { type: "ArrayExpression" }>["elements"][number]} ArrayElement
 * @typedef {PropertyNode["value"] | PropertyNode["key"] | ObjectMember | ArrayElement} StyleNode
 * @typedef {Extract<Expression, { type: "Literal" }> | Extract<Expression, { type: "TemplateLiteral" }>["quasis"][number]} StyleString
 */

/**
 * @param {unknown} value
 * @returns {value is string} Whether `value` is a string.
 */
function isString(value) {
  return typeof value === "string";
}

/**
 * @param {object} node
 * @returns {node is { expression: StyleNode }} Whether `node` wraps an expression, as a TypeScript `as` or `!` does.
 */
export function wrapsExpression(node) {
  return (
    "expression" in node &&
    "type" in node &&
    isString(node.type) &&
    node.type.startsWith("TS")
  );
}

/**
 * @param {StyleNode | undefined} key
 * @returns {string | undefined} The name an object property key writes, as a name or as a string.
 */
function keyName(key) {
  if (key?.type === "Identifier") return key.name;
  return key?.type === "Literal" && isString(key.value) ? key.value : undefined;
}

/**
 * Reads every string a `:style` expression writes. A string that is the value
 * of an object property comes with the property's name; a string that stands
 * alone holds whole declarations, and has no property.
 *
 * @param {StyleNode | null | undefined} node
 * @param {string | undefined} property
 * @param {(property: string | undefined, value: string, node: StyleString) => void} emit
 */
export function styleStrings(node, property, emit) {
  if (!node) return;
  switch (node.type) {
    case "Literal":
      if (isString(node.value)) emit(property, node.value, node);
      return;
    case "TemplateLiteral":
      if (node.expressions.length === 0 && node.quasis.length === 1)
        emit(
          property,
          node.quasis[0].value.cooked ?? node.quasis[0].value.raw,
          node.quasis[0],
        );
      return;
    case "ObjectExpression":
      for (const member of node.properties) {
        if (member.type !== "Property" || member.computed) continue;
        const name = keyName(member.key);
        if (name !== undefined) styleStrings(member.value, name, emit);
      }
      return;
    case "ArrayExpression":
      for (const element of node.elements)
        styleStrings(element, undefined, emit);
      return;
    case "ConditionalExpression":
      styleStrings(node.consequent, property, emit);
      styleStrings(node.alternate, property, emit);
      return;
    case "LogicalExpression":
      styleStrings(node.left, property, emit);
      styleStrings(node.right, property, emit);
      return;
    default:
      if (wrapsExpression(node)) styleStrings(node.expression, property, emit);
  }
}

/**
 * @param {import("eslint").Rule.Node} node A string literal or a template element of a script.
 * @returns {boolean} Whether `node` is the value of a mask property in an object, such as `maskImage: "linear-gradient(#000, transparent)"`: a colour in a mask is alpha only.
 */
export function isMaskValue(node) {
  const value = node.type === "TemplateElement" ? node.parent : node;
  const property = value.parent;
  if (property?.type !== "Property" || property.value !== value) return false;
  const name = keyName(property.key);
  return name !== undefined && isMaskProperty(name);
}
