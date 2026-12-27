import {
  readdirSync,
  readFileSync,
  realpathSync,
  existsSync,
  statSync,
} from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PRESENTER = fileURLToPath(
  new URL(
    "../layers/dms-core/app/composables/useApiErrorPresenter.ts",
    import.meta.url,
  ),
);
const SKIP = new Set(["node_modules", "dist", "tests", "test", "fixtures"]);

/** @typedef {typeof import("typescript")} TypeScript */
/** @typedef {import("typescript").Node} TsNode */
/** @typedef {import("typescript").Expression} TsExpression */
/** @typedef {import("typescript").SourceFile} TsSourceFile */
/** @typedef {import("../../checks/api-error-presentation.mjs").ApiErrorScript} ApiErrorScript */
/** @typedef {import("../../checks/api-error-presentation.mjs").ApiErrorToastCall} ApiErrorToastCall */
/** @typedef {import("../../checks/api-error-presentation.mjs").SfcParser} SfcParser */

/**
 * @typedef {object} DestructuredBinding
 * @property {string} binding The destructured property.
 * @property {TsExpression} owner The object it is destructured from.
 */

/** @typedef {TsExpression | import("typescript").FunctionDeclaration | DestructuredBinding} Binding */

/**
 * What each scope of a file declares, by name: an initializer, a function, a
 * destructured property with its owner, or `undefined` for a value the file does not show,
 * such as a parameter.
 *
 * @typedef {Map<TsNode, Map<string, Binding | undefined>>} Bindings
 */

/**
 * @typedef {object} Scope
 * @property {TypeScript} ts The TypeScript module.
 * @property {TsSourceFile} tree The parsed source file.
 * @property {Bindings} bindings What the scopes of the file declare.
 */

/**
 * @typedef {object} Dependencies
 * @property {TypeScript} ts The TypeScript module.
 * @property {SfcParser["parse"]} parse The Vue SFC parser.
 */

/**
 * @typedef {((id: "typescript") => TypeScript) & ((id: "vue/compiler-sfc") => typeof import("vue/compiler-sfc"))} DependencyLoader
 */

/** @type {(from: string) => DependencyLoader} */
const requireFrom = createRequire;

/**
 * @param {string} root
 * @returns {Dependencies} The `typescript` module and the Vue SFC parser resolved from the package of `root`.
 */
function dependencies(root) {
  let directory = resolve(root);
  if (!statSync(directory).isDirectory()) directory = dirname(directory);
  while (!existsSync(join(directory, "package.json"))) {
    const parent = dirname(directory);
    if (parent === directory) throw new Error(`No package.json above ${root}`);
    directory = parent;
  }
  try {
    const require = requireFrom(join(directory, "package.json"));
    return {
      ts: require("typescript"),
      parse: require("vue/compiler-sfc").parse,
    };
  } catch (error) {
    throw new Error(
      `Install typescript and vue in ${directory} to check API error presentation`,
      { cause: error },
    );
  }
}

/**
 * Runtime sources only. Test fixtures and generated directories are excluded.
 * @param {string} root
 * @returns {string[]} The runtime source files under `root`.
 */
export function apiErrorSources(root) {
  if (!statSync(root).isDirectory()) return [resolve(root)];
  return readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.startsWith(".") || SKIP.has(entry.name)) return [];
    const path = join(root, entry.name);
    if (entry.isDirectory()) return apiErrorSources(path);
    return /\.(?:vue|[cm]?tsx?)$/.test(entry.name) &&
      !/\.(?:test|spec|d)\.ts$/.test(entry.name)
      ? [resolve(path)]
      : [];
  });
}

/**
 * Parses both Vue script blocks without treating template text as JavaScript.
 * @param {string} file
 * @param {string} source
 * @param {SfcParser} tools
 * @returns {ApiErrorScript[]} One entry per script block of the file.
 */
export function apiErrorScripts(file, source, tools) {
  if (!file.endsWith(".vue")) return [{ source, offset: 0 }];
  const { descriptor, errors } = tools.parse(source, { filename: file });
  if (errors.length)
    throw new Error(`Cannot parse ${file}: ${errors.join(", ")}`);
  return [descriptor.script, descriptor.scriptSetup]
    .filter((block) => block !== null && block !== undefined)
    .map((block) => ({
      source: block.content,
      offset: block.loc.start.offset,
      isSetup: block === descriptor.scriptSetup,
    }));
}

/**
 * @param {import("typescript").VariableDeclaration | import("typescript").ParameterDeclaration | import("typescript").FunctionDeclaration} declaration
 * @param {TypeScript} ts
 * @returns {TsNode} The node whose scope holds what `declaration` declares.
 */
function scopeOf(declaration, ts) {
  const isVar =
    ts.isVariableDeclarationList(declaration.parent) &&
    !(declaration.parent.flags & ts.NodeFlags.BlockScoped);
  /** @type {TsNode} */
  let scope = declaration.parent;
  while (
    !ts.isSourceFile(scope) &&
    !ts.isModuleBlock(scope) &&
    !ts.isFunctionLike(scope) &&
    (isVar ||
      !(
        ts.isBlock(scope) ||
        ts.isCaseBlock(scope) ||
        ts.isForStatement(scope) ||
        ts.isForOfStatement(scope) ||
        ts.isForInStatement(scope) ||
        ts.isCatchClause(scope)
      ))
  )
    scope = scope.parent;
  return scope;
}

/**
 * @param {TsSourceFile} tree
 * @param {TypeScript} ts
 * @returns {Bindings} What the variables, parameters and functions of `tree` declare, by scope.
 */
function bindingsOf(tree, ts) {
  /** @type {Bindings} */
  const bindings = new Map();
  /**
   * @param {TsNode} scope
   * @param {import("typescript").BindingName} name
   * @param {Binding | undefined} value
   */
  const declare = (scope, name, value) => {
    if (ts.isIdentifier(name)) {
      const names = bindings.get(scope) ?? new Map();
      bindings.set(scope, names.set(name.text, value));
      return;
    }
    for (const item of name.elements) {
      if (ts.isOmittedExpression(item)) continue;
      const isProperty =
        ts.isObjectBindingPattern(name) && ts.isIdentifier(item.name);
      declare(
        scope,
        item.name,
        isProperty && value && !("binding" in value)
          ? {
              binding: (item.propertyName ?? item.name).getText(tree),
              owner: value,
            }
          : undefined,
      );
    }
  };
  /** @param {TsNode} node */
  const visit = (node) => {
    if (ts.isVariableDeclaration(node))
      declare(scopeOf(node, ts), node.name, node.initializer);
    if (ts.isParameter(node)) declare(scopeOf(node, ts), node.name, undefined);
    if (ts.isFunctionDeclaration(node) && node.name)
      declare(scopeOf(node, ts), node.name, node);
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return bindings;
}

/**
 * @param {Scope} scope
 * @param {import("typescript").Identifier} identifier
 * @returns {Binding | undefined} What the nearest declaration of `identifier` holds, or `undefined` when the file does not show it.
 */
function bindingFor({ bindings }, identifier) {
  /** @type {TsNode} */
  let node = identifier;
  while (node.parent) {
    node = node.parent;
    const names = bindings.get(node);
    if (names?.has(identifier.text)) return names.get(identifier.text);
  }
  return undefined;
}

/**
 * @param {TypeScript} ts
 * @param {TsNode | undefined} node
 * @returns {TsNode | undefined} `node` without its wrappers (parentheses, assertions), or `undefined` when it is missing.
 */
function unwrap(ts, node) {
  while (
    node &&
    (ts.isParenthesizedExpression(node) ||
      ts.isAsExpression(node) ||
      ts.isSatisfiesExpression(node) ||
      ts.isNonNullExpression(node))
  )
    node = node.expression;
  return node;
}

/**
 * @param {Scope} scope
 * @param {TsNode | undefined} node
 * @param {Set<TsNode>} [seen]
 * @returns {TsNode | undefined} The initializer `node` resolves to through the scope's bindings, or `node` when it does not resolve.
 */
function resolveBinding(scope, node, seen = new Set()) {
  const { ts } = scope;
  node = unwrap(ts, node);
  const next =
    node && ts.isIdentifier(node) ? bindingFor(scope, node) : undefined;
  if (!next || "binding" in next || seen.has(next)) return node;
  seen.add(next);
  return resolveBinding(scope, next, seen);
}

/**
 * @param {Scope} scope
 * @param {TsNode | undefined} node
 * @returns {boolean} Whether `node` resolves to `toast` or a `useToast()` call.
 */
function isToast(scope, node) {
  const { ts, tree } = scope;
  node = resolveBinding(scope, node);
  return Boolean(
    node &&
    ((ts.isIdentifier(node) && node.text === "toast") ||
      (ts.isCallExpression(node) &&
        node.expression.getText(tree) === "useToast")),
  );
}

/**
 * @param {string} name
 * @returns {name is "add" | "update"} Whether `name` is `add` or `update`.
 */
function isToastMethod(name) {
  return name === "add" || name === "update";
}

/**
 * @param {Scope} scope
 * @param {import("typescript").CallExpression} call
 * @returns {"add" | "update" | null} The toast method `call` invokes, or `null` when it is not one.
 */
function methodOf(scope, call) {
  const { ts } = scope;
  const expression = unwrap(ts, call.expression);
  if (
    expression &&
    ts.isPropertyAccessExpression(expression) &&
    isToast(scope, expression.expression) &&
    isToastMethod(expression.name.text)
  )
    return expression.name.text;
  if (expression && ts.isIdentifier(expression)) {
    const binding = bindingFor(scope, expression);
    if (
      binding &&
      "binding" in binding &&
      isToast(scope, binding.owner) &&
      isToastMethod(binding.binding)
    )
      return binding.binding;
  }
  return null;
}

/**
 * @param {Scope} scope
 * @param {TsNode | undefined} payload
 * @returns {string} The toast color the payload sets: `neutral` when it sets none, `dynamic` when it cannot be read.
 */
function colorOf(scope, payload) {
  const { ts, tree } = scope;
  payload = resolveBinding(scope, payload);
  if (!payload || !ts.isObjectLiteralExpression(payload)) return "dynamic";
  if (payload.properties.some(ts.isSpreadAssignment)) return "dynamic";
  const color = payload.properties.find(
    (property) => property.name?.getText(tree).replace(/["']/g, "") === "color",
  );
  if (!color) return "neutral";
  const value = resolveBinding(
    scope,
    ts.isPropertyAssignment(color) ? color.initializer : color.name,
  );
  if (!value) return "dynamic";
  if (ts.isStringLiteralLike(value)) return value.text;
  if (
    ts.isPropertyAccessExpression(value) &&
    value.expression.getText(tree) === "Color"
  )
    return value.name.text;
  return "dynamic";
}

/**
 * @param {Scope} scope
 * @returns {Set<TsNode>} The functions the file passes to `.catch()`, or to `.then()` as its second argument, inline or by name.
 */
function rejectionHandlers(scope) {
  const { ts, tree } = scope;
  /** @type {Set<TsNode>} */
  const handlers = new Set();
  /** @param {TsNode} node */
  const visit = (node) => {
    const method = ts.isCallExpression(node)
      ? unwrap(ts, node.expression)
      : undefined;
    if (
      ts.isCallExpression(node) &&
      method &&
      ts.isPropertyAccessExpression(method) &&
      ["catch", "then"].includes(method.name.text)
    ) {
      const handler = resolveBinding(
        scope,
        node.arguments[method.name.text === "catch" ? 0 : 1],
      );
      if (handler) handlers.add(handler);
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return handlers;
}

/**
 * @param {Scope} scope
 * @param {Set<TsNode>} handlers
 * @param {TsNode} node
 * @param {string | null} failure
 * @param {ApiErrorToastCall[]} calls
 */
function collectToastCalls(scope, handlers, node, failure, calls) {
  const { ts, tree } = scope;
  if (ts.isFunctionLike(node) && handlers.has(node))
    failure = node.parameters[0]?.name.getText(tree) ?? "";
  if (ts.isCatchClause(node)) {
    collectToastCalls(
      scope,
      handlers,
      node.block,
      node.variableDeclaration?.name.getText(tree) ?? "",
      calls,
    );
    return;
  }
  if (ts.isCallExpression(node)) {
    const method = methodOf(scope, node);
    if (method) {
      const payload = node.arguments[method === "update" ? 1 : 0];
      const color = colorOf(scope, payload);
      if (color === "error" || (failure !== null && color !== "success"))
        calls.push({ node, payload, method, failure, color, tree });
    }
  }
  ts.forEachChild(node, (child) =>
    collectToastCalls(scope, handlers, child, failure, calls),
  );
}

/**
 * Analyzes local toast bindings and failure regions. Cross-file effects are not inferred.
 * @param {string} source
 * @param {string} file
 * @param {TypeScript} ts
 * @returns {ApiErrorToastCall[]} The `add` and `update` toast calls that show an error or sit in a failure region.
 */
export function analyzeApiErrorScript(source, file, ts) {
  const tree = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  /** @type {ApiErrorToastCall[]} */
  const calls = [];
  const scope = { ts, tree, bindings: bindingsOf(tree, ts) };
  collectToastCalls(scope, rejectionHandlers(scope), tree, null, calls);
  return calls;
}

/**
 * Returns diagnostics for local failure toasts outside the canonical presenter.
 * @param {string[]} roots
 * @returns {string[]} One diagnostic per local failure toast under `roots`.
 */
export function checkApiErrorPresentation(roots) {
  return roots.flatMap((root) => {
    const tools = dependencies(root);
    return apiErrorSources(resolve(root)).flatMap((file) => {
      if (file === PRESENTER) return [];
      const source = readFileSync(file, "utf8");
      return apiErrorScripts(file, source, tools).flatMap((script) =>
        analyzeApiErrorScript(script.source, file, tools.ts).map(({ node }) => {
          const offset = script.offset + node.getStart();
          const line = source.slice(0, offset).split("\n").length;
          return `${file}:${line}: Use useApiErrorPresenter().presentError(error, { fallbackKey })`;
        }),
      );
    });
  });
}

/**
 * Runs the checker with development dependencies resolved from each frontend root.
 * @param {string[]} roots
 */
export function assertApiErrorPresentation(roots) {
  const diagnostics = checkApiErrorPresentation(roots);
  if (diagnostics.length) throw new Error(diagnostics.join("\n"));
}

if (
  process.argv[1] &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
) {
  const roots = process.argv.slice(2);
  if (!roots.length)
    throw new Error("Pass frontend app or layers directories to check");
  assertApiErrorPresentation(roots);
}
