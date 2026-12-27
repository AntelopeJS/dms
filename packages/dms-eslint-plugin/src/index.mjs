import { readFileSync } from "node:fs";
import { cssLanguage } from "./css-language.mjs";
import { listen } from "./listen.mjs";

export { variablesDeclaredIn } from "./variables.mjs";

/**
 * @typedef {import("./debt.mjs").DesignRule} DesignRule
 * @typedef {import("eslint").Rule.RuleModule} RuleModule
 * @typedef {import("eslint").ESLint.Plugin} Plugin
 * @typedef {import("eslint").Linter.Config} Config
 */

const DOCS =
  "https://github.com/AntelopeJS/dms/blob/main/packages/dms-eslint-plugin/docs/rules.md";

/** @type {Readonly<Record<DesignRule, string>>} */
const RULES = {
  "no-raw-control":
    "Disallow a raw HTML control that a design-system atom replaces.",
  "no-undo-class":
    "Disallow a class that undoes a size the component's variant never forces.",
  "no-hard-colour": "Disallow a colour that does not come from the theme.",
  "no-off-scale-text": "Disallow a text size off the type scale.",
  "no-off-scale-typography":
    "Disallow a font weight, line height or letter spacing off the type scale.",
  "no-off-scale-radius": "Disallow a radius off the radius scale.",
  "no-raw-shadow": "Disallow a shadow that is not a shadow token.",
  "no-off-scale-spacing": "Disallow a spacing off the spacing scale.",
  "no-arbitrary-layer": "Disallow an arbitrary z-index instead of a step.",
  "no-raw-effect":
    "Disallow a backdrop blur or a gradient that does not read a themed variable.",
  "no-unknown-variable":
    "Disallow a CSS variable that the design, the settings and the file do not name.",
  "no-raw-border-width":
    "Disallow a literal border width instead of the border width tokens.",
  "no-full-radius":
    "Disallow a full radius outside an avatar instead of the pill radius.",
  "no-mono-outside-code":
    "Disallow the code font outside code content instead of the label and data fonts.",
  "no-raw-nav-style":
    "Disallow a style of the sidebar or of the active menu item that does not come from the nav and sidebar variables.",
  "no-fixed-surface-shadow":
    "Disallow a fixed shadow step on a card or a control instead of the shadow of the design's surface atom.",
  "no-fixed-card-frame":
    "Disallow a fixed corner radius or border width on a card instead of the card's radius and border width variables.",
};

const FIXABLE = new Set([
  "no-raw-border-width",
  "no-full-radius",
  "no-mono-outside-code",
  "no-fixed-surface-shadow",
  "no-fixed-card-frame",
]);

const SOURCES = ["**/*.vue", "**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx}"];
const STYLESHEETS = ["**/*.css"];
const NOT_SOURCES = [
  "**/*.{test,spec,stories}.*",
  "**/*.d.{ts,mts,cts}",
  "**/{test,tests,__tests__,e2e,fixtures,playground,stories}/**",
  "server/**",
  "**/layers/*/server/**",
];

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
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
);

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
      ...(FIXABLE.has(rule) && { fixable: "code" }),
      ...(rule === "no-mono-outside-code" && { hasSuggestions: true }),
      messages: { debt: "{{message}}", alternative: "Use {{replacement}}." },
    },
    create: (context) => listen(context, rule),
  };
}

/** @type {Record<DesignRule, RuleModule>} */
const rules = {
  "no-raw-control": ruleModule("no-raw-control"),
  "no-undo-class": ruleModule("no-undo-class"),
  "no-hard-colour": ruleModule("no-hard-colour"),
  "no-off-scale-text": ruleModule("no-off-scale-text"),
  "no-off-scale-typography": ruleModule("no-off-scale-typography"),
  "no-off-scale-radius": ruleModule("no-off-scale-radius"),
  "no-raw-shadow": ruleModule("no-raw-shadow"),
  "no-off-scale-spacing": ruleModule("no-off-scale-spacing"),
  "no-arbitrary-layer": ruleModule("no-arbitrary-layer"),
  "no-raw-effect": ruleModule("no-raw-effect"),
  "no-unknown-variable": ruleModule("no-unknown-variable"),
  "no-raw-border-width": ruleModule("no-raw-border-width"),
  "no-full-radius": ruleModule("no-full-radius"),
  "no-mono-outside-code": ruleModule("no-mono-outside-code"),
  "no-raw-nav-style": ruleModule("no-raw-nav-style"),
  "no-fixed-surface-shadow": ruleModule("no-fixed-surface-shadow"),
  "no-fixed-card-frame": ruleModule("no-fixed-card-frame"),
};

/** @type {import("eslint").Linter.RulesRecord} */
const designRules = {};
for (const rule of Object.keys(rules)) designRules[`dms/${rule}`] = "error";

/** @type {import("eslint").Linter.RulesRecord} */
const stylesheetRules = { ...designRules };
delete stylesheetRules["dms/no-raw-control"];
delete stylesheetRules["dms/no-undo-class"];

/** @type {Plugin & { rules: Record<DesignRule, RuleModule>, languages: { css: typeof cssLanguage }, configs: { recommended: Config[] } }} */
const plugin = {
  meta: {
    name: "@antelopejs/dms-eslint-plugin",
    version: hasVersion(manifest) ? manifest.version : undefined,
    namespace: "dms",
  },
  rules,
  languages: { css: cssLanguage },
  configs: { recommended: [] },
};

plugin.configs.recommended = [
  {
    name: "@antelopejs/dms-eslint-plugin/recommended",
    files: SOURCES,
    ignores: NOT_SOURCES,
    plugins: { dms: plugin },
    rules: designRules,
  },
  {
    name: "@antelopejs/dms-eslint-plugin/recommended-css",
    files: STYLESHEETS,
    ignores: NOT_SOURCES,
    plugins: { dms: plugin },
    language: "dms/css",
    rules: stylesheetRules,
  },
];

export default plugin;
