import { wrapsExpression } from "./style-expressions.mjs";

/**
 * @typedef {import("./style-expressions.mjs").StyleNode} Node
 * @typedef {import("./style-expressions.mjs").StyleString} StyleString
 * @typedef {import("./template-types.mjs").TemplateContainer} TemplateContainer
 * @typedef {object} Leaf
 * A string a template expression can evaluate to.
 * @property {string} value The string.
 * @property {StyleString} node The literal or template element that writes it.
 * @property {boolean} certain Whether the expression evaluates to it every time, and not only on one branch of a conditional or a logical expression.
 * @property {boolean} bound Whether the string is written in the script, behind an identifier of the template.
 * @typedef {{ leaves: Leaf[], complete: boolean }} Resolved
 * What an expression evaluates to: every string it can be, and whether every way it evaluates is one of them.
 * @typedef {{ type: "ReturnStatement", argument: Node | null }} ReturnNode
 * @typedef {{ type: "BlockStatement", body: object[] }} BlockNode
 * @typedef {{ resolve: (container: TemplateContainer | null | undefined) => Resolved }} Bindings
 */

const CONSTANT_CALLS = new Set(["ref", "shallowRef"]);
const FUNCTIONS = new Set([
  "FunctionDeclaration",
  "FunctionExpression",
  "ArrowFunctionExpression",
]);
const SKIPPED_KEYS = new Set(["parent", "loc", "range", "tokens", "comments"]);

/**
 * @param {unknown} value
 * @returns {value is string} Whether `value` is a string.
 */
function isString(value) {
  return typeof value === "string";
}

/**
 * @param {unknown} value
 * @returns {value is { type: string }} Whether `value` is a syntax tree node.
 */
function isNode(value) {
  return (
    typeof value === "object" &&
    value !== null &&
    "type" in value &&
    isString(value.type)
  );
}

/**
 * @param {object} node
 * @returns {node is ReturnNode} Whether `node` is a `return`.
 */
function isReturn(node) {
  return "type" in node && node.type === "ReturnStatement";
}

/**
 * @param {unknown} node
 * @returns {node is BlockNode} Whether `node` is a block with a list of statements.
 */
function isBlock(node) {
  return (
    isNode(node) &&
    node.type === "BlockStatement" &&
    "body" in node &&
    Array.isArray(node.body)
  );
}

/**
 * @param {unknown} node
 * @param {ReturnNode[]} found
 */
function collectReturns(node, found) {
  if (!isNode(node) || FUNCTIONS.has(node.type)) return;
  if (isReturn(node)) {
    found.push(node);
    return;
  }
  for (const [key, child] of Object.entries(node)) {
    if (SKIPPED_KEYS.has(key)) continue;
    if (Array.isArray(child))
      for (const item of child) collectReturns(item, found);
    else collectReturns(child, found);
  }
}

/**
 * @param {import("eslint").AST.Program} program
 * @returns {Map<string, Node>} The initializer of each top-level `const` of the script.
 */
function topLevelConstants(program) {
  /** @type {Map<string, Node>} */
  const constants = new Map();
  for (const statement of program.body) {
    const declaration =
      statement.type === "ExportNamedDeclaration"
        ? statement.declaration
        : statement;
    if (declaration?.type !== "VariableDeclaration") continue;
    if (declaration.kind !== "const") continue;
    for (const { id, init } of declaration.declarations)
      if (id.type === "Identifier" && init) constants.set(id.name, init);
  }
  return constants;
}

/**
 * Reads what a template expression evaluates to from the file's own script:
 * a string, an expression-free template string, each branch of a conditional
 * or a logical expression, an array's elements, a TypeScript cast, and an
 * identifier bound by a top-level `const` of the script to one of those, to
 * `computed(() => …)` of one (every `return` of a block body), or to `ref(…)`
 * or `shallowRef(…)` of one, which reads the initial value. An identifier of
 * the template itself (a `v-for` or slot variable), a `let`, an import, a
 * prop and a cycle do not resolve.
 *
 * @param {import("eslint").AST.Program} program The script of the file.
 * @returns {Bindings} The resolver of the file's expressions.
 */
export function createBindings(program) {
  const constants = topLevelConstants(program);
  return {
    resolve(container) {
      /** @type {Leaf[]} */
      const leaves = [];
      let complete = true;
      const locals = new Set(
        container?.references
          ?.filter((reference) => reference.variable)
          .map((reference) => reference.id),
      );
      /** @type {Set<string>} */
      const entered = new Set();

      /**
       * @param {Node | null | undefined} node
       * @param {boolean} certain
       * @param {boolean} bound
       * @param {boolean} shadowed Whether a local of a function body can hide the script's constants.
       */
      const visit = (node, certain, bound, shadowed) => {
        if (!node) {
          complete = false;
          return;
        }
        switch (node.type) {
          case "Literal":
            if (isString(node.value))
              leaves.push({ value: node.value, node, certain, bound });
            else complete = false;
            return;
          case "TemplateLiteral":
            if (node.expressions.length === 0 && node.quasis.length === 1) {
              const [quasi] = node.quasis;
              leaves.push({
                value: quasi.value.cooked ?? quasi.value.raw,
                node: quasi,
                certain,
                bound,
              });
            } else complete = false;
            return;
          case "ConditionalExpression":
            visit(node.consequent, false, bound, shadowed);
            visit(node.alternate, false, bound, shadowed);
            return;
          case "LogicalExpression":
            visit(node.left, false, bound, shadowed);
            visit(node.right, false, bound, shadowed);
            return;
          case "ArrayExpression":
            for (const element of node.elements)
              visit(element, certain, bound, shadowed);
            return;
          case "Identifier":
            visitIdentifier(node, certain, shadowed);
            return;
          case "CallExpression":
            visitCall(node, certain, bound, shadowed);
            return;
          default:
            if (wrapsExpression(node))
              visit(node.expression, certain, bound, shadowed);
            else complete = false;
        }
      };

      /**
       * @param {Extract<Node, { type: "Identifier" }>} node
       * @param {boolean} certain
       * @param {boolean} shadowed
       */
      const visitIdentifier = (node, certain, shadowed) => {
        const init =
          shadowed || locals.has(node) ? undefined : constants.get(node.name);
        if (!init || entered.has(node.name)) {
          complete = false;
          return;
        }
        entered.add(node.name);
        visit(init, certain, true, false);
        entered.delete(node.name);
      };

      /**
       * @param {Extract<Node, { type: "CallExpression" }>} node
       * @param {boolean} certain
       * @param {boolean} bound
       * @param {boolean} shadowed
       */
      const visitCall = (node, certain, bound, shadowed) => {
        const { callee } = node;
        if (callee.type !== "Identifier") complete = false;
        else if (CONSTANT_CALLS.has(callee.name))
          visit(node.arguments[0], certain, bound, shadowed);
        else if (callee.name === "computed")
          visitGetter(node.arguments[0], certain, bound, shadowed);
        else complete = false;
      };

      /**
       * @param {Node | undefined} getter The argument of `computed`.
       * @param {boolean} certain
       * @param {boolean} bound
       * @param {boolean} shadowed
       */
      const visitGetter = (getter, certain, bound, shadowed) => {
        if (
          getter?.type !== "ArrowFunctionExpression" &&
          getter?.type !== "FunctionExpression"
        ) {
          complete = false;
          return;
        }
        const { body } = getter;
        if (!isBlock(body)) {
          visit(body, certain, bound, shadowed || getter.params.length > 0);
          return;
        }
        const last = body.body.at(-1);
        if (
          !isNode(last) ||
          (last.type !== "ReturnStatement" && last.type !== "ThrowStatement")
        )
          complete = false;
        /** @type {ReturnNode[]} */
        const returns = [];
        collectReturns(body, returns);
        if (returns.length === 0) complete = false;
        for (const { argument } of returns)
          visit(argument, certain, bound, true);
      };

      visit(container?.expression, true, false, false);
      return { leaves, complete };
    },
  };
}
