import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_INPUT,
  DesignError,
  parseDesign,
  resolveDesign,
} from "../../dist/index.js";

const fixtures = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "fixtures",
);

/**
 * @param {string} name
 * @returns {string}
 */
export const fixtureFolder = (name) => join(fixtures, name);

/**
 * @param {string} path
 * @returns {string}
 */
export const fixtureText = (path) => readFileSync(join(fixtures, path), "utf8");

/**
 * @param {string} name
 * @returns {(file: string) => string | undefined}
 */
export const fixtureReader = (name) => (file) => {
  try {
    return readFileSync(join(fixtures, name, file), "utf8");
  } catch {
    return undefined;
  }
};

/**
 * @param {string} folder
 * @returns {{ name: string, text: string }[]}
 */
export const fixtureFiles = (folder) =>
  readdirSync(join(fixtures, folder))
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => ({ name, text: fixtureText(`${folder}/${name}`) }));

/**
 * @param {unknown} value
 * @returns {value is string}
 */
const isText = (value) => typeof value === "string";

/**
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
 * @param {import("node:test").TestContext} t
 * @param {Record<string, unknown>} files
 * @param {Record<string, string>} links
 * @returns {string}
 */
export const onDisk = (t, files, links) => {
  const root = mkdtempSync(join(tmpdir(), "dms-design-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(
      join(root, path),
      isText(content) ? content : JSON.stringify(content),
    );
  }
  for (const [path, target] of Object.entries(links)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    symlinkSync(target, join(root, path));
  }
  return root;
};

/**
 * @param {{ base?: object, light?: object, dark?: object, normal?: object, increased?: object, theme?: object }} tokens
 * @returns {import("../../dist/index.js").DesignSource}
 */
export const tokensDesign = ({
  base = {},
  light,
  dark,
  normal,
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
  if (normal !== undefined || increased !== undefined) {
    /** @type {Record<string, object[]>} */
    const contexts = { normal: [], increased: [] };
    for (const [context, tokens] of Object.entries({ normal, increased })) {
      if (tokens === undefined) continue;
      files[`${context}.tokens.json`] = tokens;
      contexts[context] = [{ $ref: `${context}.tokens.json` }];
    }
    modifiers["contrast"] = { contexts };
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
 * @param {object} resolver
 * @returns {readonly import("../../dist/index.js").DesignIssue[]}
 */
export const resolverIssues = (resolver) =>
  issuesOf(() =>
    designOf({
      "theme.json": { resolver: "design.resolver.json" },
      "design.resolver.json": resolver,
      "base.tokens.json": {},
    }),
  );

/**
 * @param {object} resolver
 * @param {Record<string, object>} [files]
 * @param {import("../../dist/index.js").DesignInput} [input]
 * @returns {Record<string, string>}
 */
export const resolvedCss = (resolver, files = {}, input = DEFAULT_INPUT) => {
  const design = designOf({
    "theme.json": { resolver: "design.resolver.json" },
    "design.resolver.json": resolver,
    ...files,
  });
  if (design === undefined) throw new Error("the design has no theme.json");
  return Object.fromEntries(
    [...resolveDesign([design], input)].map(([path, token]) => [
      path,
      token.css,
    ]),
  );
};

/**
 * @param {number} value
 */
export const number = (value) => ({ $type: "number", $value: value });

/**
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
 * @param {(step: number) => string} hexOf
 */
export const palette = (hexOf) =>
  Object.fromEntries(
    [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map((step) => [
      step,
      { $type: "color", $value: srgb(hexOf(step)) },
    ]),
  );

/**
 * @param {readonly (string | undefined)[]} texts
 * @returns {string[]}
 */
export const sorted = (texts) =>
  texts
    .map(String)
    .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));

/**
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
