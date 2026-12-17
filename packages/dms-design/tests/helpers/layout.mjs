import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import postcss from "postcss";
import { compileDesign } from "../../dist/index.js";
import { blockOf } from "./designs.mjs";

const LAYOUT = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../dms/frontend-vue/layers/dms-layout/app",
);

/** @typedef {import("../../dist/index.js").CssBlock} CssBlock */
/** @typedef {import("../../dist/index.js").DmsDefaultDesign} DmsDefaultDesign */
/** @typedef {CssBlock | `outside${string}`} DeclarationBlock */

/**
 * @typedef {object} Declaration
 * @property {string} file
 * @property {DeclarationBlock} block
 * @property {string} variable
 * @property {string} [value]
 */

/**
 * The variables the `dms-sidebar` scope remaps inside the sidebar, each to the
 * sidebar's own variable that the design declares: a rule that points a
 * variable at another declares no design value.
 */
const SCOPE_BLOCK = "outside .dms-sidebar";
const SCOPE_REMAP = /^var\(--dms-(?:sidebar|nav)-[a-z-]+\)$/u;

/**
 * @param {Declaration} declaration
 * @returns {boolean} Whether the declaration is a remap of the sidebar scope.
 */
const isScopeRemap = ({ block, value }) =>
  block === SCOPE_BLOCK && value !== undefined && SCOPE_REMAP.test(value);

/** @type {readonly (readonly [CssBlock, string])[]} */
const SELECTORS = [
  ["base", ":root, :host"],
  ["light", ":root"],
  ["dark", ".dark"],
  ["light-increased-contrast", ":root.dms-increase-contrast"],
  [
    "dark-increased-contrast",
    ":root.dms-increase-contrast.dark, .dms-increase-contrast .dark",
  ],
];

const BLOCK_OF_SELECTOR = new Map(
  SELECTORS.filter(([block]) => block !== "base").map(([block, selector]) => [
    selector,
    block,
  ]),
);

const RELATIVE_IMPORT = /^["']\.\/([^"']+\.css)["']$/u;

/**
 * @param {import("postcss").Declaration} declaration
 * @returns {DeclarationBlock}
 */
const blockOfDeclaration = (declaration) => {
  const parent = declaration.parent;
  if (
    parent?.type === "atrule" &&
    "name" in parent &&
    parent.name === "theme"
  ) {
    return "base";
  }
  if (parent?.type !== "rule" || !("selector" in parent)) return "outside";
  const selector = parent.selector.replaceAll(/\s+/gu, " ");
  const layer = parent.parent;
  const inDmsLayer =
    layer?.type === "atrule" &&
    "name" in layer &&
    layer.name === "layer" &&
    layer.params === "dms";
  return (
    (inDmsLayer && BLOCK_OF_SELECTOR.get(selector)) || `outside ${selector}`
  );
};

/**
 * @returns {Declaration[]}
 */
export const layoutDeclarations = () => {
  /** @type {Declaration[]} */
  const declarations = [];
  /** @param {string} file */
  const read = (file) => {
    const root = postcss.parse(
      readFileSync(join(LAYOUT, "assets/css", file), "utf8"),
    );
    root.walkAtRules("import", (rule) => {
      const imported = RELATIVE_IMPORT.exec(rule.params)?.[1];
      if (imported !== undefined) read(imported);
    });
    root.walkDecls(/^--/u, (declaration) => {
      declarations.push({
        file,
        block: blockOfDeclaration(declaration),
        variable: declaration.prop,
        value: declaration.value,
      });
    });
  };
  read("main.css");
  return declarations;
};

/**
 * What is wrong with the variables the layout's stylesheets declare, now
 * that the DMS default holds the design values: a variable the DMS default
 * compiles is declared a second time, one it does not compile must be kept
 * in the layout with why, and a kept variable no stylesheet declares any
 * more is a stale reason.
 *
 * @param {readonly Declaration[]} declarations
 * @param {DmsDefaultDesign} dms
 * @param {Readonly<Record<`--${string}`, string>>} kept Why each variable stays in the layout
 * @returns {string[]}
 */
export const layoutFindings = (declarations, dms, kept) => {
  const css = compileDesign(dms.sources, dms).css;
  const compiled = new Set(
    SELECTORS.flatMap(([, selector]) => [...blockOf(css, selector).keys()]),
  );
  return [
    ...declarations.flatMap((declaration) => {
      if (isScopeRemap(declaration)) return [];
      const { file, block, variable } = declaration;
      const where = `${file} ${block} ${variable}`;
      if (compiled.has(variable)) {
        return [
          `${where}: the DMS default compiles it, so the stylesheet declares a design value a second time`,
        ];
      }
      return Object.hasOwn(kept, variable)
        ? []
        : [
            `${where}: hold it in a token of the DMS default, or keep it in the layout with why`,
          ];
    }),
    ...Object.entries(kept).flatMap(([variable, reason]) =>
      declarations.some((declaration) => declaration.variable === variable)
        ? []
        : [
            `${variable}: kept in the layout (${reason}) but no stylesheet declares it`,
          ],
    ),
  ];
};
