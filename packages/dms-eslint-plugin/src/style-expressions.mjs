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
 * @typedef {Extract<Expression, { type: "MemberExpression" }>} MemberNode
 * @typedef {Extract<Expression, { type: "AssignmentExpression" }>} AssignmentNode
 * @typedef {Extract<Expression, { type: "CallExpression" }>} CallNode
 * @typedef {{ property: string | undefined, value: StyleNode | null | undefined }} StyleWrite
 * One value a script writes to an element's `style`, with the property it
 * sets, or no property when the value holds whole declarations.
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
 * @param {StyleNode | MemberNode["property"] | undefined} key
 * @returns {string | undefined} The name an object property key writes, as a name or as a string.
 */
export function keyName(key) {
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
 * @param {AssignmentNode["left"] | CallNode["arguments"][number] | CallNode["callee"] | undefined} node
 * @returns {node is MemberNode} Whether `node` is `<anything>.style`, the style of an element.
 */
function isElementStyle(node) {
  return (
    node?.type === "MemberExpression" &&
    !node.computed &&
    node.property.type === "Identifier" &&
    node.property.name === "style"
  );
}

/**
 * @param {AssignmentNode["left"]} target
 * @returns {{ property: string | undefined } | undefined} What `target` writes when it is a property of an element's `style`: `cssText` holds whole declarations, any other name is a property.
 */
function styleTarget(target) {
  if (target.type !== "MemberExpression" || !isElementStyle(target.object))
    return undefined;
  const name =
    target.computed && target.property.type !== "Literal"
      ? undefined
      : keyName(target.property);
  if (name === undefined) return undefined;
  return { property: name === "cssText" ? undefined : name };
}

/**
 * @param {AssignmentNode | CallNode} node
 * @returns {StyleWrite[]} The values `node` writes to an element's style: `el.style.fontSize = "13px"`, `el.style.cssText = "…"`, `el.style.setProperty("font-size", "13px")` and `Object.assign(el.style, { … })`.
 */
export function elementStyleWrites(node) {
  if (node.type === "AssignmentExpression") {
    const target = node.operator === "=" ? styleTarget(node.left) : undefined;
    return target ? [{ property: target.property, value: node.right }] : [];
  }
  const { callee, arguments: args } = node;
  if (callee.type !== "MemberExpression" || callee.computed) return [];
  const method = keyName(callee.property);
  if (method === "setProperty" && isElementStyle(callee.object))
    return args[0]?.type === "Literal" && isString(args[0].value)
      ? [{ property: args[0].value, value: args[1] }]
      : [];
  if (
    method === "assign" &&
    callee.object.type === "Identifier" &&
    callee.object.name === "Object" &&
    isElementStyle(args[0])
  )
    return args.slice(1).map((value) => ({ property: undefined, value }));
  return [];
}

/**
 * @param {import("eslint").Rule.Node} node
 * @returns {import("eslint").Rule.Node} The outermost expression `node` can be the value of: the conditionals, logical expressions and casts above it.
 */
function outermostValue(node) {
  const { parent } = node;
  const passesOn =
    (parent?.type === "ConditionalExpression" && parent.test !== node) ||
    parent?.type === "LogicalExpression" ||
    (parent && wrapsExpression(parent));
  return passesOn ? outermostValue(parent) : node;
}

/**
 * @param {import("eslint").Rule.Node} node A string literal or a template element of a script.
 * @returns {boolean} Whether `node` is a value of a mask property, in an object such as `{ maskImage: "linear-gradient(#000, transparent)" }` or written to an element's style: a colour in a mask is alpha only.
 */
export function isMaskValue(node) {
  const value = outermostValue(
    node.type === "TemplateElement" ? node.parent : node,
  );
  const { parent } = value;
  if (parent?.type === "Property") {
    const name = parent.value === value ? keyName(parent.key) : undefined;
    return name !== undefined && isMaskProperty(name);
  }
  return (
    (parent?.type === "AssignmentExpression" ||
      parent?.type === "CallExpression") &&
    elementStyleWrites(parent).some(
      (write) =>
        write.value === value &&
        write.property !== undefined &&
        isMaskProperty(write.property),
    )
  );
}
