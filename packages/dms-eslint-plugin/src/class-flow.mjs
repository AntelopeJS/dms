import { wrapsExpression } from "./style-expressions.mjs";

/**
 * @typedef {{ type: string } & Record<string, unknown>} Node
 * A node of the script or of the template. ESTree's types do not cover the template's `V*` nodes, so a node is read by its fields.
 * @typedef {Record<string, unknown>} Fields An object the template parser builds, such as a reference or a variable, which has no `type`.
 * @typedef {"list" | "theme" | "compounds"} Mode
 * How a node is read once a class position reaches it. A `list` is a class list: a string, a template literal, the elements of an array, the branches of a conditional, the keys of an object. A `theme` is a `tv()` or Nuxt UI theme, whose values at any depth are class lists and whose keys are none. `compounds` is the array of `compoundVariants` or `compoundSlots`, of which only each `class` value is a class list.
 * @typedef {(string | null)[]} Path
 * The properties still to pick from the value a node stands for, outermost first; `null` is any one.
 * @typedef {{ node: Node, path: Path }} Source An expression an identifier stands for, with the path that picks its value.
 * @typedef {object} Flow
 * @property {Set<Node>} found The `Literal` and `TemplateElement` nodes read as classes.
 * @property {Map<Node, Set<string>>} entered The ways each node was read, so that a cycle of constants ends.
 * @property {(id: Node) => Source[]} sourcesOf The expressions an identifier stands for.
 * @typedef {(flow: Flow, node: Node, mode: Mode, path: Path) => void} Reader
 */

export const COMPOUNDS_NAME =
  /(?:^|_)COMPOUNDS$|[a-z0-9]Compounds$|^compound(?:Variants|Slots)$/;
/** The functions that join their arguments into one class list. */
export const JOINERS = new Set([
  "cn",
  "clsx",
  "cx",
  "classnames",
  "classNames",
  "twMerge",
  "twJoin",
  "normalizeClass",
]);
const PASS_THROUGH_CALLS = new Set([
  "computed",
  "ref",
  "shallowRef",
  "readonly",
  "toValue",
  "unref",
]);
const LIST_METHODS = new Set(["join", "filter", "concat", "trim", "flat"]);
const THEME_SKIPS = new Set([
  "defaultVariants",
  "tv",
  "twMergeConfig",
  "colors",
  "icons",
]);
const COMPOUND_CLASS = new Set(["class", "className"]);
const FUNCTIONS = new Set([
  "FunctionDeclaration",
  "FunctionExpression",
  "ArrowFunctionExpression",
]);
const SKIPPED_KEYS = new Set(["parent", "loc", "range", "tokens", "comments"]);
/** The longest path followed: a cycle that adds a property at each turn, as `return f.cache[k]` in `f` does, ends there. */
const LONGEST_PATH = 8;

/**
 * @param {unknown} value
 * @returns {value is string} Whether `value` is a string.
 */
function isString(value) {
  return typeof value === "string";
}

/**
 * @param {unknown} value
 * @returns {value is Node} Whether `value` is a syntax tree node.
 */
export function isNode(value) {
  return (
    typeof value === "object" &&
    value !== null &&
    "type" in value &&
    isString(value.type)
  );
}

/**
 * @param {Fields} node
 * @param {string} key
 * @returns {Node | undefined} The node `node` holds in the field `key`.
 */
export function nodeField(node, key) {
  const value = node[key];
  return isNode(value) ? value : undefined;
}

/**
 * @param {unknown} value
 * @returns {value is Fields} Whether `value` is an object.
 */
function isFields(value) {
  return typeof value === "object" && value !== null;
}

/**
 * @param {Fields} node
 * @param {string} key
 * @returns {Fields | undefined} The object `node` holds in the field `key`.
 */
export function fieldsOf(node, key) {
  const value = node[key];
  return isFields(value) ? value : undefined;
}

/**
 * @param {Fields} node
 * @param {string} key
 * @returns {Fields[]} The objects `node` holds in the list field `key`.
 */
export function fieldsListOf(node, key) {
  const value = node[key];
  return Array.isArray(value) ? value.filter(isFields) : [];
}

/**
 * @param {Fields} node
 * @param {string} key
 * @returns {Node[]} The nodes `node` holds in the list field `key`, without the holes of an array.
 */
export function listField(node, key) {
  const value = node[key];
  return Array.isArray(value) ? value.filter(isNode) : [];
}

/**
 * @param {Fields} node
 * @param {string} key
 * @returns {string | undefined} The string `node` holds in the field `key`.
 */
export function stringField(node, key) {
  const value = node[key];
  return isString(value) ? value : undefined;
}

/**
 * @param {Node | undefined} key The key of an object member, or the name of a property.
 * @returns {string | undefined} The name `key` writes: an identifier, a string, or a name of the template.
 */
export function keyText(key) {
  if (!key) return undefined;
  if (key.type === "Identifier") return stringField(key, "name");
  if (key.type === "Literal") return stringField(key, "value");
  if (key.type === "VIdentifier")
    return stringField(key, "rawName") ?? stringField(key, "name");
  return undefined;
}

/**
 * @param {Node} member
 * @returns {string | undefined} The name an object member is written with, when it is not computed.
 */
function memberName(member) {
  return member.computed === true
    ? undefined
    : keyText(nodeField(member, "key"));
}

/**
 * @param {Node} node A string literal or a template literal.
 * @returns {boolean} Whether `node` is a string.
 */
function isStringNode(node) {
  return (
    (node.type === "Literal" && isString(node.value)) ||
    node.type === "TemplateLiteral"
  );
}

/**
 * @param {Node} node An object.
 * @returns {boolean} Whether every property of `node` holds a string, as a slot map does and a Vue class object, whose values are conditions, does not.
 */
function holdsStrings(node) {
  const members = listField(node, "properties");
  return (
    members.length > 0 &&
    members.every((member) => {
      const value = nodeField(member, "value");
      return member.type === "Property" && value && isStringNode(value);
    })
  );
}

/**
 * @param {Node} fn
 * @returns {Node[]} The expressions `fn` returns, leaving out those of the functions inside it.
 */
function returnsOf(fn) {
  const body = nodeField(fn, "body");
  if (!body) return [];
  if (body.type !== "BlockStatement") return [body];
  /** @type {Node[]} */
  const found = [];
  /** @param {unknown} node */
  const visit = (node) => {
    if (!isNode(node) || FUNCTIONS.has(node.type)) return;
    if (node.type === "ReturnStatement") {
      const returned = nodeField(node, "argument");
      if (returned) found.push(returned);
      return;
    }
    for (const [key, child] of Object.entries(node)) {
      if (SKIPPED_KEYS.has(key)) continue;
      if (Array.isArray(child)) child.forEach(visit);
      else visit(child);
    }
  };
  listField(body, "body").forEach(visit);
  return found;
}

/**
 * Reads `node` as classes, following it through the constants and functions
 * of the file to the strings it holds.
 *
 * @param {Flow} flow
 * @param {Node | undefined} node
 * @param {Mode} mode
 * @param {Path} [path] The properties still to pick from the value of `node`.
 */
export function walk(flow, node, mode, path = []) {
  if (!node || path.length > LONGEST_PATH) return;
  const visitKey = `${mode}|${path.join(".")}`;
  const seen = flow.entered.get(node) ?? new Set();
  if (seen.has(visitKey)) return;
  seen.add(visitKey);
  flow.entered.set(node, seen);
  const read = READERS.get(node.type);
  if (read) read(flow, node, mode, path);
  else if (wrapsExpression(node))
    walk(flow, nodeField(node, "expression"), mode, path);
}

/** @type {Reader} */
function readLiteral(flow, node, _mode, path) {
  if (path.length === 0 && isString(node.value)) flow.found.add(node);
}

/** @type {Reader} */
function readTemplateLiteral(flow, node, _mode, path) {
  if (path.length > 0) return;
  for (const quasi of listField(node, "quasis")) flow.found.add(quasi);
  for (const expression of listField(node, "expressions"))
    walk(flow, expression, "list");
}

/**
 * @param {readonly string[]} fields
 * @returns {Reader} The reader of a node whose value is one of the nodes in `fields`.
 */
function readFields(fields) {
  return (flow, node, mode, path) => {
    for (const field of fields) walk(flow, nodeField(node, field), mode, path);
  };
}

/** @type {Reader} */
function readSum(flow, node, mode, path) {
  if (node.operator !== "+" || path.length > 0) return;
  walk(flow, nodeField(node, "left"), mode);
  walk(flow, nodeField(node, "right"), mode);
}

/** @type {Reader} */
function readArray(flow, node, mode, path) {
  const [head, ...rest] = path;
  if (path.length > 0 && head !== null) return;
  for (const element of listField(node, "elements"))
    walk(flow, element, mode, path.length > 0 ? rest : path);
}

/** @type {Reader} */
function readIdentifier(flow, node, mode, path) {
  for (const source of flow.sourcesOf(node))
    walk(flow, source.node, mode, [...source.path, ...path]);
}

/** @type {Reader} */
function readMember(flow, node, mode, path) {
  const property = nodeField(node, "property");
  const name = node.computed === true ? undefined : keyText(property);
  walk(flow, nodeField(node, "object"), mode, [name ?? null, ...path]);
}

/** @type {Reader} */
function readFunction(flow, node, mode, path) {
  for (const returned of returnsOf(node)) walk(flow, returned, mode, path);
}

/** @type {Reader} */
function readObject(flow, node, given, path) {
  const mode =
    given === "list" && path.length === 0 && holdsStrings(node)
      ? "theme"
      : given;
  for (const member of listField(node, "properties")) {
    if (member.type === "SpreadElement")
      walk(flow, nodeField(member, "argument"), mode, path);
    else if (path.length > 0) pickMember(flow, member, mode, path);
    else readMemberValue(flow, member, mode);
  }
}

/**
 * @param {Flow} flow
 * @param {Node} member
 * @param {Mode} mode
 * @param {Path} path The properties still to pick, which are not none.
 */
function pickMember(flow, member, mode, path) {
  const [head, ...rest] = path;
  const name = memberName(member);
  if (head === null || name === undefined || name === head)
    walk(flow, nodeField(member, "value"), mode, rest);
}

/**
 * @param {Flow} flow
 * @param {Node} member A property of an object read whole.
 * @param {Mode} mode
 */
function readMemberValue(flow, member, mode) {
  const name = memberName(member);
  const value = nodeField(member, "value");
  if (mode === "list") {
    const key = nodeField(member, "key");
    if (member.computed === true || key?.type === "Literal")
      walk(flow, key, "list");
  } else if (mode === "compounds") {
    if (name !== undefined && COMPOUND_CLASS.has(name))
      walk(flow, value, "theme");
  } else if (name !== undefined && THEME_SKIPS.has(name)) return;
  else if (name !== undefined && COMPOUNDS_NAME.test(name))
    walk(flow, value, "compounds");
  else walk(flow, value, "theme");
}

/** @type {Reader} */
function readCall(flow, node, mode, path) {
  const callee = nodeField(node, "callee");
  if (!callee) return;
  const [first] = listField(node, "arguments");
  if (callee.type === "Identifier") {
    const name = stringField(callee, "name") ?? "";
    if (PASS_THROUGH_CALLS.has(name))
      return walk(
        flow,
        first,
        mode,
        path[0] === "value" ? path.slice(1) : path,
      );
    if (!JOINERS.has(name) && name !== "tv")
      return walk(flow, callee, mode, path);
    if (path.length > 0) return;
    if (name === "tv") return walk(flow, first, "theme");
    return readJoinedClasses(flow, node);
  }
  readMethodCall(flow, node, callee, mode, path);
}

/**
 * @param {Flow} flow
 * @param {Node} call A call of a class joiner such as `cn()`.
 */
export function readJoinedClasses(flow, call) {
  for (const argument of listField(call, "arguments"))
    walk(flow, argument, "list");
}

/**
 * @param {Flow} flow
 * @param {Node} node
 * @param {Node} callee
 * @param {Mode} mode
 * @param {Path} path
 */
function readMethodCall(flow, node, callee, mode, path) {
  if (callee.type !== "MemberExpression" || callee.computed === true) return;
  const method = keyText(nodeField(callee, "property"));
  if (method === undefined || !LIST_METHODS.has(method)) return;
  walk(flow, nodeField(callee, "object"), mode, path);
  if (method === "concat")
    for (const argument of listField(node, "arguments"))
      walk(flow, argument, mode, path);
}

/** @type {readonly (readonly [string, Reader])[]} */
const READER_ENTRIES = [
  ["Literal", readLiteral],
  ["TemplateLiteral", readTemplateLiteral],
  ["ConditionalExpression", readFields(["consequent", "alternate"])],
  ["LogicalExpression", readFields(["left", "right"])],
  ["BinaryExpression", readSum],
  ["ArrayExpression", readArray],
  ["SpreadElement", readFields(["argument"])],
  ["ObjectExpression", readObject],
  ["Identifier", readIdentifier],
  ["MemberExpression", readMember],
  ["ChainExpression", readFields(["expression"])],
  ["AssignmentPattern", readFields(["right"])],
  ["CallExpression", readCall],
  ["FunctionExpression", readFunction],
  ["ArrowFunctionExpression", readFunction],
  ["FunctionDeclaration", readFunction],
];
const READERS = new Map(READER_ENTRIES);
