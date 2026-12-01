import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DesignError, parseDesign } from "../../dist/index.js";

const fixtures = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "fixtures",
);

/**
 * The folder of a fixture design system.
 * @param {string} name
 * @returns {string}
 */
export const fixtureFolder = (name) => join(fixtures, name);

/**
 * The text of a fixture file.
 * @param {string} path
 * @returns {string}
 */
export const fixtureText = (path) => readFileSync(join(fixtures, path), "utf8");

/**
 * @param {unknown} value
 * @returns {value is string}
 */
const isText = (value) => typeof value === "string";

/**
 * A design system parsed from files held in memory: a string is the file's
 * text, anything else is written as JSON.
 * @param {Record<string, unknown>} files
 * @returns {import("../../dist/index.js").DesignSource | undefined}
 */
export const designOf = (files) =>
  parseDesign((file) => {
    if (!Object.hasOwn(files, file)) return undefined;
    const content = files[file];
    return isText(content) ? content : JSON.stringify(content);
  });

/**
 * A design system whose resolver has a `base` set and, for each context
 * given, one token file.
 * @param {{ base?: object, light?: object, dark?: object, increased?: object, theme?: object }} tokens
 * @returns {import("../../dist/index.js").DesignSource}
 */
export const tokensDesign = ({
  base = {},
  light,
  dark,
  increased,
  theme = {},
}) => {
  /** @type {Record<string, unknown>} */
  const files = { "base.tokens.json": base };
  /** @type {Record<string, unknown>} */
  const modifiers = {};
  if (light !== undefined || dark !== undefined) {
    files["light.tokens.json"] = light ?? {};
    files["dark.tokens.json"] = dark ?? {};
    modifiers["theme"] = {
      contexts: {
        light: [{ $ref: "light.tokens.json" }],
        dark: [{ $ref: "dark.tokens.json" }],
      },
    };
  }
  if (increased !== undefined) {
    files["increased.tokens.json"] = increased;
    modifiers["contrast"] = {
      contexts: { normal: [], increased: [{ $ref: "increased.tokens.json" }] },
    };
  }
  const design = designOf({
    "theme.json": { ...theme, resolver: "design.resolver.json" },
    "design.resolver.json": {
      version: "2025.10",
      sets: { base: { sources: [{ $ref: "base.tokens.json" }] } },
      modifiers,
      resolutionOrder: [
        { $ref: "#/sets/base" },
        ...Object.keys(modifiers).map((name) => ({
          $ref: `#/modifiers/${name}`,
        })),
      ],
    },
    ...files,
  });
  if (design === undefined) throw new Error("the design has no theme.json");
  return design;
};

/**
 * The issues a call throws as a DesignError.
 * @param {() => unknown} action
 * @returns {readonly import("../../dist/index.js").DesignIssue[]}
 */
export const issuesOf = (action) => {
  try {
    action();
  } catch (error) {
    if (error instanceof DesignError) return error.issues;
    throw error;
  }
  throw new Error("expected a DesignError");
};

/**
 * A color token value in sRGB from a six-digit hex.
 * @param {string} hex
 * @param {number} [alpha]
 */
export const srgb = (hex, alpha) => {
  const color = {
    colorSpace: "srgb",
    components: [1, 3, 5].map(
      (index) => parseInt(hex.slice(index, index + 2), 16) / 255,
    ),
  };
  return alpha === undefined ? color : { ...color, alpha };
};

/**
 * The texts in code unit order.
 * @param {readonly (string | undefined)[]} texts
 * @returns {string[]}
 */
export const sorted = (texts) =>
  texts
    .map(String)
    .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));

/**
 * The declarations of one block of compiled CSS, by selector.
 * @param {string} css
 * @param {string} selector
 * @returns {Map<string, string>}
 */
export const blockOf = (css, selector) => {
  const start = css.indexOf(`  ${selector} {\n`);
  if (start === -1) return new Map();
  const body = css.slice(
    start + selector.length + 5,
    css.indexOf("\n  }", start),
  );
  return new Map(
    body.split("\n").map((line) => {
      const [name, ...value] = line.trim().slice(0, -1).split(": ");
      return [name ?? "", value.join(": ")];
    }),
  );
};
