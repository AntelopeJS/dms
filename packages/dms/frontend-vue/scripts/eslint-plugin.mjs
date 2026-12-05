import { readFileSync } from "node:fs";
import {
  classDebt,
  colourValueDebt,
  controlDebt,
} from "./design-system-debt.mjs";

/**
 * @typedef {import("./design-system-debt.mjs").DesignRule} DesignRule
 * @typedef {import("./design-system-debt.mjs").Debt} Debt
 * @typedef {import("eslint").Rule.RuleModule} RuleModule
 * @typedef {import("eslint").Rule.RuleContext} RuleContext
 * @typedef {import("eslint").Rule.RuleListener} RuleListener
 * @typedef {import("eslint").ESLint.Plugin} Plugin
 * @typedef {import("eslint").Linter.Config} Config
 * @typedef {import("eslint").AST.SourceLocation} SourceLocation
 * @typedef {{ range?: [number, number], loc?: SourceLocation | null }} Spanned
 * @typedef {Spanned & { value: string }} TemplateText
 * @typedef {Spanned & { directive: boolean, key: { name: string, rawName: string }, value: TemplateText | null }} TemplateAttribute
 * @typedef {{ namespace: string, name: string, rawName: string, startTag: Spanned & { attributes: TemplateAttribute[] } }} TemplateElement
 * @typedef {{ defineTemplateBodyVisitor: (template: object, script: RuleListener) => RuleListener }} TemplateServices
 */

const HTML_NAMESPACE = "http://www.w3.org/1999/xhtml";
const DOCS = "https://dms.antelopejs.com/docs/building/design-system-lint";
const CLASS_ATTRIBUTE = /(?:^|-)class$|Class$/;
const TOKEN = /\S+/g;

const COLOUR_ATTRIBUTES = new Set([
  "bgcolor",
  "color",
  "fill",
  "flood-color",
  "lighting-color",
  "stop-color",
  "stroke",
  "style",
]);

/** @type {Readonly<Record<DesignRule, string>>} */
const RULES = {
  "no-raw-control":
    "Disallow a raw HTML control that a design-system atom replaces.",
  "no-hard-colour": "Disallow a colour that does not come from the theme.",
  "no-off-scale-text": "Disallow a text size off the type scale.",
  "no-off-scale-typography":
    "Disallow a font weight, line height or letter spacing off the type scale.",
  "no-off-scale-radius": "Disallow a radius off the radius scale.",
  "no-raw-shadow": "Disallow a shadow that is not a shadow token.",
};

const SOURCES = ["**/*.vue", "**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx}"];
const NOT_SOURCES = [
  "**/*.{test,spec,stories}.*",
  "**/*.d.{ts,mts,cts}",
  "**/{test,tests,__tests__,e2e,fixtures,playground,stories}/**",
];

/**
 * @param {unknown} value
 * @returns {value is string} Whether `value` is a string.
 */
function isString(value) {
  return typeof value === "string";
}

/**
 * @param {unknown} services
 * @returns {services is TemplateServices} Whether the parser that read the file is `vue-eslint-parser`.
 */
function hasTemplateVisitor(services) {
  return (
    typeof services === "object" &&
    services !== null &&
    "defineTemplateBodyVisitor" in services &&
    typeof services.defineTemplateBodyVisitor === "function"
  );
}

/**
 * @param {unknown} manifest
 * @returns {manifest is { version: string }} Whether `manifest` names a version.
 */
function hasVersion(manifest) {
  return (
    typeof manifest === "object" &&
    manifest !== null &&
    "version" in manifest &&
    typeof manifest.version === "string"
  );
}

/** @type {unknown} */
const manifest = JSON.parse(
  readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
);

/** @type {WeakMap<Spanned, { found: Debt, start: number | undefined, length: number }[]>} */
const classDebtsSharedByRules = new WeakMap();

/**
 * @param {import("eslint").SourceCode} sourceCode
 * @param {Spanned} node
 * @param {string} text
 * @returns {{ found: Debt, start: number | undefined, length: number }[]} The class debts of `text`, located in the source when its text is written as is.
 */
function classDebtsOf(sourceCode, node, text) {
  const known = classDebtsSharedByRules.get(node);
  if (known) return known;
  const debts = [];
  for (const match of text.matchAll(TOKEN)) {
    const found = classDebt(match[0]);
    if (found)
      debts.push({ found, index: match.index, length: match[0].length });
  }
  const [from, to] = node.range ?? [0, 0];
  const offset = debts.length
    ? sourceCode.text.slice(from, to).indexOf(text)
    : -1;
  const located = debts.map(({ found, index, length }) => ({
    found,
    start: offset < 0 ? undefined : from + offset + index,
    length,
  }));
  classDebtsSharedByRules.set(node, located);
  return located;
}

/**
 * @param {RuleContext} context
 * @param {DesignRule} rule
 * @returns {RuleListener} The visitors that report `rule` in a `.vue` template and script or in a script file.
 */
function listen(context, rule) {
  const { sourceCode } = context;

  /**
   * @param {Spanned} node
   * @param {Debt} found
   * @param {number} [start]
   * @param {number} [length]
   */
  const report = (node, found, start, length = 0) => {
    if (!node.loc) return;
    const loc =
      start === undefined
        ? node.loc
        : {
            start: sourceCode.getLocFromIndex(start),
            end: sourceCode.getLocFromIndex(start + length),
          };
    context.report({
      loc,
      messageId: "debt",
      data: { message: found.message },
    });
  };

  /**
   * @param {Spanned} node
   * @param {string} text
   */
  const checkClasses = (node, text) => {
    for (const { found, start, length } of classDebtsOf(sourceCode, node, text))
      if (found.rule === rule) report(node, found, start, length);
  };

  /**
   * @param {Spanned} node
   * @param {string} text
   */
  const checkColour = (node, text) => {
    if (rule !== "no-hard-colour") return;
    const found = colourValueDebt(text);
    if (found) report(node, found);
  };

  /** @type {unknown} */
  const services = sourceCode.parserServices;
  if (rule === "no-raw-control")
    return hasTemplateVisitor(services)
      ? services.defineTemplateBodyVisitor(
          {
            /** @param {TemplateElement} node */
            VElement(node) {
              if (
                node.namespace !== HTML_NAMESPACE ||
                node.rawName !== node.name
              )
                return;
              const type = node.startTag.attributes.find(
                (attribute) =>
                  !attribute.directive && attribute.key.name === "type",
              )?.value?.value;
              const found = controlDebt(node.rawName, type);
              if (found) report(node.startTag, found);
            },
          },
          {},
        )
      : {};

  /** @type {RuleListener} */
  const script = {
    Literal(node) {
      if (!isString(node.value)) return;
      checkClasses(node, node.value);
      checkColour(node, node.value);
    },
    TemplateElement(node) {
      const text = node.value.cooked ?? node.value.raw;
      checkClasses(node, text);
      checkColour(node, text);
    },
  };
  if (!hasTemplateVisitor(services)) return script;
  return services.defineTemplateBodyVisitor(
    {
      ...script,
      /** @param {TemplateAttribute} node */
      VAttribute(node) {
        if (node.directive || !node.value?.value) return;
        if (CLASS_ATTRIBUTE.test(node.key.rawName))
          checkClasses(node.value, node.value.value);
        else if (COLOUR_ATTRIBUTES.has(node.key.name))
          checkColour(node.value, node.value.value);
      },
    },
    script,
  );
}

/**
 * @param {DesignRule} rule
 * @returns {RuleModule} The ESLint rule that reports the debts of `rule`.
 */
function ruleModule(rule) {
  return {
    meta: {
      type: "problem",
      docs: { description: RULES[rule], url: `${DOCS}#${rule}` },
      schema: [],
      messages: { debt: "{{message}}" },
    },
    create: (context) => listen(context, rule),
  };
}

/** @type {Record<DesignRule, RuleModule>} */
const rules = {
  "no-raw-control": ruleModule("no-raw-control"),
  "no-hard-colour": ruleModule("no-hard-colour"),
  "no-off-scale-text": ruleModule("no-off-scale-text"),
  "no-off-scale-typography": ruleModule("no-off-scale-typography"),
  "no-off-scale-radius": ruleModule("no-off-scale-radius"),
  "no-raw-shadow": ruleModule("no-raw-shadow"),
};

/** @type {import("eslint").Linter.RulesRecord} */
const designRules = {};
for (const rule of Object.keys(rules)) designRules[`dms/${rule}`] = "error";

/** @type {Plugin & { rules: Record<DesignRule, RuleModule>, configs: { recommended: Config } }} */
const plugin = {
  meta: {
    name: "@antelopejs/dms/eslint-plugin",
    version: hasVersion(manifest) ? manifest.version : undefined,
    namespace: "dms",
  },
  rules,
  configs: { recommended: {} },
};

plugin.configs.recommended = {
  name: "@antelopejs/dms/design-system",
  files: SOURCES,
  ignores: NOT_SOURCES,
  plugins: { dms: plugin },
  rules: designRules,
};

export default plugin;
