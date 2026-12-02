import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import postcss from "postcss";
import {
  compileDesign,
  DEFAULT_INPUT,
  resolveDesign,
} from "../../dist/index.js";
import { blockOf, tokensDesign } from "./designs.mjs";

const LAYOUT = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../dms/frontend-vue/layers/dms-layout/app",
);

/** @typedef {import("../../dist/index.js").DmsDefaultDesign} DmsDefaultDesign */

/**
 * @typedef {object} Declaration
 * @property {string} file
 * @property {string} block The CSS block it sits in, or `outside …`.
 * @property {string} variable
 * @property {string} value
 */

/**
 * @typedef {object} NotToken
 * @property {"formula" | "layout"} kept
 * @property {string} reason
 */

/** @type {readonly (readonly [string, string])[]} */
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
 * @param {string} value
 * @returns {string}
 */
const normalize = (value) =>
  value
    .replaceAll(/\s+/gu, " ")
    .replaceAll(/\(\s/gu, "(")
    .replaceAll(/\s\)/gu, ")")
    .trim();

/**
 * @param {import("postcss").Declaration} declaration
 * @returns {string}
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
 * The custom properties the dashboard's stylesheets declare: `main.css` and
 * the stylesheets it imports by relative path, each declaration with its
 * block, or `outside …` when it sits in no token block.
 *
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
        value: normalize(declaration.value),
      });
    });
  };
  read("main.css");
  return declarations;
};

/**
 * The palette of each role in `dmsColors()` of the layout's `app.config.ts`.
 *
 * @returns {Record<string, string>}
 */
export const appConfigColors = () => {
  const source = readFileSync(join(LAYOUT, "app.config.ts"), "utf8");
  const body = /function dmsColors\(\)[^{]*\{\s*return \{([^}]*)\}/u.exec(
    source,
  )?.[1];
  if (body === undefined) throw new Error("app.config.ts has no dmsColors()");
  return Object.fromEntries(
    [...body.matchAll(/(\w+): "([\w-]+)"/gu)].map(([, role, palette]) => [
      role ?? "",
      palette ?? "",
    ]),
  );
};

/**
 * @param {string} text
 * @returns {string[]}
 */
const topLevelParts = (text) => {
  const parts = [""];
  let depth = 0;
  for (const character of text) {
    if (character === "(") depth++;
    if (character === ")") depth--;
    if (character === "," && depth === 0) parts.push("");
    else parts[parts.length - 1] += character;
  }
  return parts.map((part) => part.trim());
};

/**
 * @param {string} text
 * @returns {object | undefined}
 */
const color = (text) => {
  const hex = /^#[\da-f]{6}$/iu.test(text) ? text.slice(1) : undefined;
  const rgb = /^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)$/u.exec(text);
  const channels =
    hex === undefined
      ? rgb?.slice(1, 4).map(Number)
      : [0, 2, 4].map((index) => parseInt(hex.slice(index, index + 2), 16));
  if (channels === undefined) return undefined;
  const value = {
    colorSpace: "srgb",
    components: channels.map((channel) => channel / 255),
  };
  return rgb === null ? value : { ...value, alpha: Number(rgb[4]) };
};

/**
 * @param {string} text
 * @returns {object | undefined}
 */
const length = (text) => {
  if (text === "0") return { value: 0, unit: "px" };
  const match = /^(-?[\d.]+)(px|rem)$/u.exec(text);
  return match === null
    ? undefined
    : { value: Number(match[1]), unit: match[2] };
};

/**
 * @param {string} text
 * @returns {object | undefined}
 */
const shadowLayer = (text) => {
  const colorText = /rgb\([^)]*\)|#[\da-f]{6}/iu.exec(text)?.[0];
  const layerColor = colorText === undefined ? undefined : color(colorText);
  if (colorText === undefined || layerColor === undefined) return undefined;
  const words = text.replace(colorText, "").trim().split(" ");
  const inset = words[0] === "inset";
  const lengths = (inset ? words.slice(1) : words).map(length);
  if (lengths.length < 2 || lengths.length > 4) return undefined;
  if (lengths.some((value) => value === undefined)) return undefined;
  const zero = { value: 0, unit: "px" };
  const [offsetX, offsetY, blur = zero, spread = zero] = lengths;
  return { color: layerColor, offsetX, offsetY, blur, spread, inset };
};

/**
 * The DTCG token a fixed CSS value stands for, or undefined when no DTCG type
 * holds it: colors, lengths, durations, easing curves, font stacks and
 * shadows, the forms the dashboard's stylesheets write.
 *
 * @param {string} variable
 * @param {string} text
 * @returns {{ $type: string, $value: unknown } | undefined}
 */
const literalToken = (variable, text) => {
  if (variable.startsWith("--font-")) {
    return {
      $type: "fontFamily",
      $value: topLevelParts(text).map((family) => family.replaceAll('"', "")),
    };
  }
  const literalColor = color(text);
  if (literalColor !== undefined)
    return { $type: "color", $value: literalColor };
  const easing = /^cubic-bezier\(([^)]+)\)$/u.exec(text)?.[1];
  if (easing !== undefined) {
    return { $type: "cubicBezier", $value: easing.split(",").map(Number) };
  }
  const duration = /^([\d.]+)(ms|s)$/u.exec(text);
  if (duration !== null) {
    return {
      $type: "duration",
      $value: { value: Number(duration[1]), unit: duration[2] },
    };
  }
  const dimension = text === "0" ? undefined : length(text);
  if (dimension !== undefined) return { $type: "dimension", $value: dimension };
  const layers = topLevelParts(text).map(shadowLayer);
  return layers.every((layer) => layer !== undefined)
    ? { $type: "shadow", $value: layers }
    : undefined;
};

/**
 * @param {{ $type: string, $value: unknown }} token
 * @returns {string | undefined}
 */
const cssOf = (token) =>
  resolveDesign([tokensDesign({ base: { value: token } })], DEFAULT_INPUT).get(
    "value",
  )?.css;

/**
 * @param {DmsDefaultDesign} dms
 * @returns {Set<string>}
 */
const contrastTargets = (dms) =>
  new Set(
    dms.sources.flatMap((source) =>
      source.layers
        .filter(
          (layer) =>
            layer.when?.axis === "contrast" &&
            layer.when.context === "increased",
        )
        .flatMap((layer) =>
          layer.tokens.flatMap((token) =>
            token.value.kind === "alias"
              ? [`--${token.value.target.replaceAll(".", "-")}`]
              : [],
          ),
        ),
    ),
  );

/**
 * @typedef {object} Coverage
 * @property {DmsDefaultDesign} dms
 * @property {ReadonlyMap<string, ReadonlyMap<string, string>>} compiled
 * @property {Readonly<Record<string, NotToken>>} notTokens
 */

/**
 * @param {DmsDefaultDesign} dms
 * @param {string} block
 * @param {string} variable
 * @returns {string | undefined}
 */
const formulaOf = (dms, block, variable) =>
  Object.entries(dms.formulas).find(([name]) => name === block)?.[1]?.[
    variable
  ];

/**
 * @param {Declaration} declaration
 * @param {Coverage} coverage
 * @returns {string | undefined}
 */
const declarationFinding = (
  { file, block, variable, value },
  { dms, compiled, notTokens },
) => {
  const where = `${file} ${block} ${variable}`;
  const classified = notTokens[`${block} ${variable}`];
  const output = compiled.get(block)?.get(variable);
  if (classified?.kept === "layout") {
    return [...compiled.values()].some((map) => map.has(variable))
      ? `${where}: stays in the layout (${classified.reason}), yet the DMS default compiles it`
      : undefined;
  }
  if (classified?.kept === "formula" || value.includes("var(")) {
    return output === value
      ? undefined
      : `${where}: the stylesheet declares ${value}, the DMS default compiles ${output ?? "nothing"}`;
  }
  const token = literalToken(variable, value);
  if (token === undefined) {
    return `${where}: ${value} is a fixed value no DTCG type holds: classify it with where it lives and why`;
  }
  const formula = formulaOf(dms, block, variable);
  if (formula !== undefined) {
    return `${where}: the fixed value ${value} is a DMS formula, ${formula}: hold it in a token`;
  }
  if (output === undefined) {
    return `${where}: no token of the DMS default declares the fixed value ${value}: add one, or classify it with where it lives and why`;
  }
  return output === cssOf(token)
    ? undefined
    : `${where}: the stylesheet declares ${value}, the DMS default compiles ${output}`;
};

/**
 * Checks the DMS default against the stylesheet declarations: each fixed
 * value compiles from a token to the same CSS, each formula compiles
 * verbatim, each other fixed value is classified with where it lives and
 * why, and the DMS default compiles nothing else but the per-theme values
 * its contrast modifier aliases and the variables it adds on purpose, which
 * no stylesheet declares. Returns one finding per problem.
 *
 * @param {readonly Declaration[]} declarations
 * @param {DmsDefaultDesign} dms
 * @param {Readonly<Record<string, NotToken>>} notTokens By `<block> <variable>`.
 * @param {Readonly<Record<string, string>>} [added] Why the default adds each variable no stylesheet declares.
 * @returns {string[]}
 */
export const coverageFindings = (declarations, dms, notTokens, added = {}) => {
  const css = compileDesign(dms.sources, dms).css;
  const compiled = new Map(
    SELECTORS.map(([block, selector]) => [block, blockOf(css, selector)]),
  );
  const coverage = { dms, compiled, notTokens };
  const declared = new Set(
    declarations.map(({ block, variable }) => `${block} ${variable}`),
  );
  const helpers = contrastTargets(dms);
  return [
    ...declarations.flatMap(
      (declaration) => declarationFinding(declaration, coverage) ?? [],
    ),
    ...Object.entries(notTokens).flatMap(([key, { reason }]) =>
      declared.has(key)
        ? []
        : [`${key}: classified (${reason}) but no stylesheet declares it`],
    ),
    ...[...compiled].flatMap(([block, variables]) =>
      [...variables].flatMap(([variable, output]) =>
        (helpers.has(variable) && (block === "light" || block === "dark")) ||
        declared.has(`${block} ${variable}`) ||
        Object.hasOwn(added, variable)
          ? []
          : [
              `${block} ${variable}: the DMS default compiles ${output}, which no stylesheet declares`,
            ],
      ),
    ),
    ...Object.entries(added).flatMap(([variable, reason]) => {
      const file = declarations.find(
        (declaration) => declaration.variable === variable,
      )?.file;
      if (file !== undefined) {
        return [
          `${variable}: classified as added (${reason}), yet ${file} declares it`,
        ];
      }
      return [...compiled.values()].some((variables) => variables.has(variable))
        ? []
        : [
            `${variable}: classified as added (${reason}) but the DMS default does not compile it`,
          ];
    }),
  ];
};
