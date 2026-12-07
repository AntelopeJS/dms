import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { publicComponentName } from "./public-components.mjs";

/**
 * @typedef {import("eslint").Rule.RuleModule} RuleModule
 * @typedef {import("eslint").Rule.RuleContext} RuleContext
 * @typedef {import("eslint").Rule.Node} Node
 * @typedef {import("estree").ImportDeclaration} ImportDeclaration
 * @typedef {import("estree").ImportExpression} ImportExpression
 * @typedef {import("estree").ExportNamedDeclaration} ExportNamedDeclaration
 * @typedef {import("estree").ExportAllDeclaration} ExportAllDeclaration
 * @typedef {import("estree").Identifier} Identifier
 * @typedef {import("estree").SourceLocation} SourceLocation
 * @typedef {{ name: string, loc: SourceLocation | null | undefined }} Read
 * @typedef {{ defineTemplateBodyVisitor: (template: object, script?: object) => object }} TemplateServices
 */

const LAYERS = fileURLToPath(new URL("../layers", import.meta.url));
const LAYER_ALIAS = /^#(dms-[a-z]+)\/(.+)$/;
const DMS_NAME = /^(?:Lazy)?Dms[A-Z]/;

/**
 * @param {string} specifier
 * @param {string} importer
 * @returns {string | undefined} The absolute path a relative or `#dms-<layer>/` specifier names.
 */
function importedPath(specifier, importer) {
  if (specifier.startsWith(".")) return resolve(dirname(importer), specifier);
  const alias = LAYER_ALIAS.exec(specifier);
  return alias ? join(LAYERS, alias[1], alias[2]) : undefined;
}

/**
 * @param {ImportExpression["source"]} source
 * @returns {string | undefined} The specifier a dynamic import names, when it is written as one string.
 */
function staticSpecifier(source) {
  if (source.type === "Literal") return String(source.value);
  if (source.type === "TemplateLiteral" && source.expressions.length === 0)
    return source.quasis[0]?.value.cooked ?? undefined;
  return undefined;
}

/**
 * @param {ExportNamedDeclaration | ExportAllDeclaration} node
 * @returns {boolean} Whether a re-export hands on a value, not only types.
 */
function reExportsValue(node) {
  if (node.exportKind === "type") return false;
  return (
    node.type === "ExportAllDeclaration" ||
    node.specifiers.some((specifier) => specifier.exportKind !== "type")
  );
}

/**
 * @param {ImportDeclaration} node
 * @returns {Identifier[]} The value bindings an import declares.
 */
function valueBindings(node) {
  if (node.importKind === "type") return [];
  return node.specifiers
    .filter((specifier) => specifier.importKind !== "type")
    .map((specifier) => specifier.local);
}

/**
 * @param {unknown} services
 * @returns {services is TemplateServices} Whether `vue-eslint-parser` read the file.
 */
function hasTemplateVisitor(services) {
  return (
    services instanceof Object &&
    "defineTemplateBodyVisitor" in services &&
    services.defineTemplateBodyVisitor instanceof Function
  );
}

/**
 * @param {unknown} value
 * @returns {value is { type: unknown }} Whether `value` is a node of a syntax tree.
 */
function isSyntaxNode(value) {
  return value instanceof Object && "type" in value;
}

/**
 * @param {unknown} node
 * @returns {Read[]} The identifiers an expression or a pattern reads, property names left out.
 */
function readIdentifiers(node) {
  if (!isSyntaxNode(node)) return [];
  if (node.type === "Identifier" && "name" in node && "loc" in node)
    return [{ name: String(node.name), loc: node.loc }];
  return Object.entries(node).flatMap(([key, child]) => {
    if (key === "parent" || key === "loc" || key === "range") return [];
    if (key === "property" && "computed" in node && !node.computed) return [];
    if (key === "key" && node.type === "Property") return [];
    return Array.isArray(child)
      ? child.flatMap(readIdentifiers)
      : readIdentifiers(child);
  });
}

/** @type {RuleModule} */
const noPublicComponentImport = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Render a public component by its registered name, so a component registered in its place reaches every view.",
    },
    messages: {
      import:
        "{{name}} is a public component: render it by its registered name (`<{{name}}>`, `'{{name}}'` in `:is`, `publicComponent(\"{{name}}\")` in script), not from its file, so a component registered in its place reaches this view.",
      isImported:
        "`:is` renders {{name}} from its file: write the registered name as a string, `'{{name}}'`.",
      isUndefined:
        "`:is` reads {{name}}, which nothing here defines: write the registered name as a string, `'{{name}}'`.",
    },
    schema: [],
  },
  create(context) {
    /** @type {Map<string, string>} */
    const imported = new Map();
    /** @type {Set<string>} */
    const declared = new Set();
    /**
     * @param {Node} node
     * @param {string | undefined} specifier
     */
    function reportPublicSource(node, specifier) {
      const path = specifier && importedPath(specifier, context.filename);
      const name = path && publicComponentName(path);
      if (name) context.report({ node, messageId: "import", data: { name } });
    }
    const script = {
      /** @param {ImportDeclaration & Node} node */
      ImportDeclaration(node) {
        const bindings = valueBindings(node);
        for (const binding of node.specifiers) declared.add(binding.local.name);
        const path = importedPath(String(node.source.value), context.filename);
        const name = path && publicComponentName(path);
        if (!name || bindings.length === 0) return;
        for (const binding of bindings) imported.set(binding.name, name);
        context.report({ node, messageId: "import", data: { name } });
      },
      /** @param {ImportExpression & Node} node */
      ImportExpression(node) {
        reportPublicSource(node, staticSpecifier(node.source));
      },
      /** @param {ExportNamedDeclaration & Node} node */
      ExportNamedDeclaration(node) {
        if (node.source && reExportsValue(node))
          reportPublicSource(node, String(node.source.value));
      },
      /** @param {ExportAllDeclaration & Node} node */
      ExportAllDeclaration(node) {
        if (reExportsValue(node))
          reportPublicSource(node, String(node.source.value));
      },
      /** @param {Node} node */
      "Program > VariableDeclaration > VariableDeclarator"(node) {
        if (node.type === "VariableDeclarator")
          for (const id of readIdentifiers(node.id)) declared.add(id.name);
      },
      /** @param {Node} node */
      "Program > FunctionDeclaration"(node) {
        if (node.type === "FunctionDeclaration" && node.id)
          declared.add(node.id.name);
      },
    };
    /** @type {unknown} */
    const services = context.sourceCode.parserServices;
    if (!hasTemplateVisitor(services)) return script;
    return services.defineTemplateBodyVisitor(
      {
        /** @param {{ value: { expression?: object } | null }} node */
        "VAttribute[directive=true][key.name.name='bind'][key.argument.name='is']"(
          node,
        ) {
          const expression = node.value?.expression;
          if (!expression) return;
          for (const { name, loc } of readIdentifiers(expression)) {
            if (!loc) continue;
            const component = imported.get(name);
            if (component)
              context.report({
                loc,
                messageId: "isImported",
                data: { name: component },
              });
            else if (DMS_NAME.test(name) && !declared.has(name))
              context.report({
                loc,
                messageId: "isUndefined",
                data: { name: name.replace(/^Lazy/, "") },
              });
          }
        },
      },
      script,
    );
  },
};

export default {
  meta: { name: "dms-layers" },
  rules: { "no-public-component-import": noPublicComponentImport },
};
