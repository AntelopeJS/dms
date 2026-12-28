import {
  COMPOUNDS_NAME,
  JOINERS,
  fieldsListOf,
  fieldsOf,
  isNode,
  keyText,
  listField,
  nodeField,
  readJoinedClasses,
  stringField,
  walk,
} from "./class-flow.mjs";
import { wrapsExpression } from "./style-expressions.mjs";

/**
 * @typedef {import("./class-flow.mjs").Node} Node
 * @typedef {import("./class-flow.mjs").Mode} Mode
 * @typedef {import("./class-flow.mjs").Flow} Flow
 * @typedef {import("./class-flow.mjs").Source} Source
 * @typedef {Parameters<import("eslint").SourceCode["getScope"]>[0]} ScriptNode A node of the script, which the scope manager reads.
 */

/**
 * The names that put a string in a class position: `class`, `className`,
 * `classes`, `headerClass`, `rowClasses`, `EYEBROW_CLASS`, `active-class`.
 */
export const CLASS_NAME =
  /(?:^|[-_])(?:class|CLASS)(?:es|ES|Name|NAME|_NAME)?$|[a-z0-9]Class(?:es|Name)?$/;
const UI_NAME = /^ui$|(?:^|_)(?:UI|THEME)$|[a-z0-9](?:Ui|Theme)$/;
const CLASS_LIST_METHODS = new Set(["add", "remove", "toggle", "replace"]);
const SKIPPED_KEYS = new Set(["parent", "loc", "range", "tokens", "comments"]);

/** @type {WeakMap<object, ReadonlySet<Node>>} */
const positionsOfFile = new WeakMap();

/**
 * @param {unknown} node
 * @returns {node is ScriptNode} Whether `node` belongs to the script, whose scopes the scope manager holds, and not to the template.
 */
function isScriptNode(node) {
  return isNode(node) && !node.type.startsWith("V");
}

/**
 * @param {string | undefined} name
 * @param {boolean} [objectValue] Whether the name binds an object.
 * @returns {Mode | undefined} How the value bound to `name` is read, when the name puts it in a class position.
 */
function modeOfName(name, objectValue = false) {
  if (name === undefined) return undefined;
  if (CLASS_NAME.test(name)) return objectValue ? "theme" : "list";
  if (UI_NAME.test(name)) return "theme";
  if (COMPOUNDS_NAME.test(name)) return "compounds";
  return undefined;
}

/**
 * @param {Node} node
 * @returns {Node | undefined} The parent of `node`, which the parsers set.
 */
function parentOf(node) {
  return nodeField(node, "parent");
}

/**
 * @param {Node} node
 * @returns {Node | undefined} The expression container of the template that holds `node`.
 */
function containerOf(node) {
  for (let step = node; ;) {
    if (step.type === "VExpressionContainer") return step;
    const parent = parentOf(step);
    if (!parent) return undefined;
    step = parent;
  }
}

/**
 * @param {import("./class-flow.mjs").Fields} variable A `v-for` alias.
 * @returns {Source[]} The list the alias iterates, with the path from the list to the alias.
 */
function iteratedBy(variable) {
  if (variable.kind !== "v-for") return [];
  const alias = nodeField(variable, "id");
  let step = alias;
  while (step && step.type !== "VForExpression") step = parentOf(step);
  const list = step && nodeField(step, "right");
  const [first] = step ? listField(step, "left") : [];
  if (!alias || !list) return [];
  if (first === alias) return [{ node: list, path: [null] }];
  if (first?.type !== "ObjectPattern") return [];
  for (const member of listField(first, "properties"))
    if (
      member.type === "Property" &&
      nodeField(member, "value") === alias &&
      member.computed !== true
    )
      return [
        {
          node: list,
          path: [null, keyText(nodeField(member, "key")) ?? null],
        },
      ];
  return [];
}

/**
 * @param {import("eslint").SourceCode} sourceCode
 * @returns {Flow["sourcesOf"]} The resolver of the identifiers of the file: a `const`, a function, or what a `v-for` iterates.
 */
function createResolver(sourceCode) {
  const { scopeManager } = sourceCode;
  const globalScope = scopeManager?.globalScope;
  const moduleScope =
    globalScope?.childScopes.find((scope) => scope.type === "module") ??
    globalScope;

  /**
   * @param {Node} id
   * @returns {import("./class-flow.mjs").Fields | undefined} The variable of the template that `id` reads.
   */
  const localOf = (id) => {
    const container = containerOf(id);
    if (!container) return undefined;
    const reference = fieldsListOf(container, "references").find(
      (candidate) => candidate.id === id,
    );
    return reference && fieldsOf(reference, "variable");
  };

  /**
   * @param {Node} id
   * @param {string} name
   * @returns {import("eslint").Scope.Variable | undefined} The variable of the script that `id` reads.
   */
  const variableOf = (id, name) => {
    if (containerOf(id))
      return moduleScope?.set.get(name) ?? globalScope?.set.get(name);
    if (!isScriptNode(id)) return undefined;
    /** @type {import("eslint").Scope.Scope | null} */
    let scope = sourceCode.getScope(id);
    for (; scope; scope = scope.upper) {
      const variable = scope.set.get(name);
      if (variable) return variable;
    }
    return undefined;
  };

  return (id) => {
    const name = stringField(id, "name");
    if (name === undefined) return [];
    const local = localOf(id);
    if (local) return iteratedBy(local);
    return (variableOf(id, name)?.defs ?? []).flatMap((def) => {
      const { node } = def;
      if (!isNode(node)) return [];
      if (def.type === "FunctionName") return [{ node, path: [] }];
      if (def.type !== "Variable" || def.parent?.kind !== "const") return [];
      const init = nodeField(node, "init");
      const declared = nodeField(node, "id");
      return init && declared?.type === "Identifier"
        ? [{ node: init, path: [] }]
        : [];
    });
  };
}

/**
 * @param {Node} node A property of an object or a class.
 * @returns {string | undefined} The name `node` is written with, when it is not computed.
 */
function propertyName(node) {
  return node.computed === true ? undefined : keyText(nodeField(node, "key"));
}

/**
 * @param {Flow} flow
 * @param {Node} node A property, or a field, a getter or a method of a class.
 * @param {string | undefined} name
 */
function readNamed(flow, node, name) {
  const mode = modeOfName(name);
  if (mode) walk(flow, nodeField(node, "value"), mode);
}

/**
 * @param {Node} node
 * @returns {Node} The expression `node` writes, without the TypeScript casts around it.
 */
function withoutCasts(node) {
  const inner = wrapsExpression(node)
    ? nodeField(node, "expression")
    : undefined;
  return inner ? withoutCasts(inner) : node;
}

/**
 * @param {Flow} flow
 * @param {Node} node
 */
function readDeclarator(flow, node) {
  const id = nodeField(node, "id");
  const init = nodeField(node, "init");
  if (id?.type !== "Identifier" || !init) return;
  const mode = modeOfName(
    stringField(id, "name"),
    withoutCasts(init).type === "ObjectExpression",
  );
  if (mode) walk(flow, init, mode);
}

/**
 * @param {Flow} flow
 * @param {Node} node
 */
function readFunctionDeclaration(flow, node) {
  const name = stringField(nodeField(node, "id") ?? node, "name");
  if (name !== undefined && CLASS_NAME.test(name)) walk(flow, node, "list");
}

/**
 * @param {Flow} flow
 * @param {Node} node An assignment, such as `el.className = value` or `el["className"] = value`.
 */
function readAssignment(flow, node) {
  const left = nodeField(node, "left");
  if (!left) return;
  const property = nodeField(left, "property");
  const target =
    property && (left.computed !== true || property.type === "Literal")
      ? keyText(property)
      : stringField(left, "name");
  if (target !== undefined && CLASS_NAME.test(target))
    walk(flow, nodeField(node, "right"), "list");
}

/**
 * @param {Flow} flow
 * @param {Node} node A call: a class joiner, `tv()` or a change to an element's `classList`.
 */
function readCallRoot(flow, node) {
  const callee = nodeField(node, "callee");
  if (!callee) return;
  if (callee.type === "Identifier") {
    const name = stringField(callee, "name") ?? "";
    if (JOINERS.has(name)) readJoinedClasses(flow, node);
    else if (name === "tv")
      walk(flow, listField(node, "arguments")[0], "theme");
    return;
  }
  const list = nodeField(callee, "object");
  const method = keyText(nodeField(callee, "property"));
  if (
    callee.type === "MemberExpression" &&
    callee.computed !== true &&
    method !== undefined &&
    CLASS_LIST_METHODS.has(method) &&
    list?.type === "MemberExpression" &&
    keyText(nodeField(list, "property")) === "classList"
  )
    readJoinedClasses(flow, node);
}

/**
 * @param {Flow} flow
 * @param {Node} node A `VAttribute` of the template.
 */
function readAttribute(flow, node) {
  const key = nodeField(node, "key");
  const argument = key && nodeField(key, "argument");
  const directive = key && nodeField(key, "name");
  if (
    node.directive !== true ||
    directive === undefined ||
    stringField(directive, "name") !== "bind" ||
    argument?.type !== "VIdentifier"
  )
    return;
  const mode = modeOfName(keyText(argument));
  const container = nodeField(node, "value");
  if (mode) walk(flow, container && nodeField(container, "expression"), mode);
}

/**
 * @param {Flow} flow
 * @param {Node} node
 */
function readRoot(flow, node) {
  switch (node.type) {
    case "Property":
    case "PropertyDefinition":
    case "MethodDefinition":
      return readNamed(flow, node, propertyName(node));
    case "VariableDeclarator":
      return readDeclarator(flow, node);
    case "FunctionDeclaration":
      return readFunctionDeclaration(flow, node);
    case "AssignmentExpression":
      return readAssignment(flow, node);
    case "CallExpression":
      return readCallRoot(flow, node);
    case "VAttribute":
      return readAttribute(flow, node);
  }
}

/**
 * @param {Node} node
 * @param {import("eslint").SourceCode["visitorKeys"]} keys
 * @returns {Node[]} The child nodes of `node`.
 */
function childrenOf(node, keys) {
  /** @type {Node[]} */
  const found = [];
  const listed = Object.hasOwn(keys, node.type) ? keys[node.type] : undefined;
  for (const key of listed ?? Object.keys(node)) {
    if (SKIPPED_KEYS.has(key)) continue;
    const child = node[key];
    if (Array.isArray(child)) found.push(...child.filter(isNode));
    else if (isNode(child)) found.push(child);
  }
  return found;
}

/**
 * Finds the strings of a file that are class lists, from where the file
 * writes them: a property, variable or function named after a class, a `ui`
 * theme, a class joiner such as `cn()` or `tv()`, and a class binding of the
 * template. Each is followed through the constants and functions of the file
 * to the strings it holds. A string that no such place reaches is not a
 * class list.
 *
 * @param {import("eslint").SourceCode} sourceCode
 * @returns {ReadonlySet<object>} The `Literal` and `TemplateElement` nodes of the file that are class lists. Every rule that reads the file shares the result.
 */
export function classPositions(sourceCode) {
  const known = positionsOfFile.get(sourceCode.ast);
  if (known) return known;
  /** @type {Flow} */
  const flow = {
    found: new Set(),
    entered: new Map(),
    sourcesOf: createResolver(sourceCode),
  };
  const { visitorKeys } = sourceCode;
  /** @param {Node} node */
  const traverse = (node) => {
    readRoot(flow, node);
    for (const child of childrenOf(node, visitorKeys)) traverse(child);
  };
  const { ast } = sourceCode;
  if (isNode(ast)) traverse(ast);
  const body = "templateBody" in ast ? ast.templateBody : undefined;
  if (isNode(body)) traverse(body);
  positionsOfFile.set(ast, flow.found);
  return flow.found;
}
