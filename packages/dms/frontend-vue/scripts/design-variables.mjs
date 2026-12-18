import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);

const SHIPPED = new URL(
  "../../../dms-eslint-plugin/src/design-variables.json",
  import.meta.url,
);
const SHIPPED_IMAGES = new URL(
  "../../../dms-eslint-plugin/src/design-image-variables.json",
  import.meta.url,
);
const DECLARATION = /(--[\w-]+)\s*:/g;
const PREFIXES = ["--tw-*", "--reka-*"];
const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];

export const REWRITE_COMMAND =
  "pnpm --dir packages/dms/frontend-vue run design-variables";

/**
 * @param {string} css
 * @returns {string[]} The custom properties `css` declares.
 */
export function declaredNames(css) {
  return [...css.matchAll(DECLARATION)].map((match) => match[1]);
}

/**
 * @param {unknown} value
 * @returns {value is string} Whether `value` is a string.
 */
function isString(value) {
  return typeof value === "string";
}

/**
 * @param {unknown} value
 * @returns {value is string[]} Whether `value` is a list of strings.
 */
function isNames(value) {
  return Array.isArray(value) && value.every(isString);
}

/**
 * @param {unknown} manifest
 * @returns {manifest is { style: string }} Whether `manifest` names its stylesheet.
 */
function hasStyle(manifest) {
  return (
    typeof manifest === "object" &&
    manifest !== null &&
    "style" in manifest &&
    isString(manifest.style)
  );
}

/**
 * @param {string} specifier A package, such as `@nuxt/ui`.
 * @returns {string} The folder of the installed package, which its `exports` need not reach.
 */
function packageFolder(specifier) {
  const folder = require.resolve
    .paths(specifier)
    ?.map((path) => join(path, specifier))
    .find((candidate) => existsSync(join(candidate, "package.json")));
  if (!folder) throw new Error(`${specifier} is not installed`);
  return folder;
}

/**
 * @returns {string} The stylesheet Nuxt UI declares its variables in.
 */
function nuxtUiStylesheet() {
  const folder = packageFolder("@nuxt/ui");
  /** @type {unknown} */
  const manifest = JSON.parse(
    readFileSync(join(folder, "package.json"), "utf8"),
  );
  if (!hasStyle(manifest)) throw new Error("@nuxt/ui names no stylesheet");
  return readFileSync(join(folder, manifest.style), "utf8");
}

/**
 * @returns {Promise<typeof import("@antelopejs/dms-design")>} The built design package.
 */
async function builtDesign() {
  try {
    return await import("@antelopejs/dms-design");
  } catch (error) {
    throw new Error(
      "@antelopejs/dms-design is not built: run `pnpm --dir packages/dms-design build`",
      { cause: error },
    );
  }
}

/**
 * @param {readonly string[]} roles
 * @returns {string[]} The variables Nuxt UI declares at run time for each color role: `--ui-<role>` and its palette steps.
 */
function roleVariables(roles) {
  return roles.flatMap((role) => [
    `--ui-${role}`,
    ...SHADES.map((shade) => `--ui-color-${role}-${shade}`),
  ]);
}

/**
 * @returns {Promise<string[]>} The variables of the compiled DMS default design, of Tailwind's theme and of Nuxt UI, with the variables of each color role and input role, then the prefixes, sorted.
 */
export async function computeDesignVariables() {
  const design = await builtDesign();
  const source = design.dmsDefaultDesign();
  const compiled = design.compileDesign(source.sources, source);
  const names = new Set([
    ...declaredNames(
      `${compiled.css}\n${compiled.componentsCss}\n${compiled.tailwindTheme}`,
    ),
    ...[
      compiled.resolved.light,
      compiled.resolved.dark,
      compiled.increasedContrast.light,
      compiled.increasedContrast.dark,
    ].flatMap((values) => Object.keys(values)),
    ...declaredNames(
      readFileSync(require.resolve("tailwindcss/theme.css"), "utf8"),
    ),
    ...declaredNames(nuxtUiStylesheet()),
    ...roleVariables([
      ...Object.keys(compiled.uiColors),
      ...Object.keys(compiled.inputRoles),
    ]),
    ...PREFIXES,
  ]);
  return [...names].sort((left, right) =>
    left < right ? -1 : left > right ? 1 : 0,
  );
}

/**
 * @param {unknown} node
 * @param {(name: string, value: string) => void} visit
 */
function eachDeclaration(node, visit) {
  if (isString(node) || !node) return;
  for (const [key, value] of Object.entries(node)) {
    if (!isString(value)) eachDeclaration(value, visit);
    else if (key.startsWith("--")) visit(key, value);
  }
}

/**
 * @returns {Promise<string[]>} The variables a design system sets to an image under some choice of the DMS default design: one declared as a gradient or a `url()`, or as another image variable, sorted.
 */
export async function computeImageVariables() {
  const design = await builtDesign();
  const source = design.dmsDefaultDesign();
  /** @type {Map<string, string[]>} */
  const declared = new Map();
  for (const tree of [source.formulas, source.choiceFormulas])
    eachDeclaration(tree, (name, value) =>
      declared.set(name, [...(declared.get(name) ?? []), value]),
    );
  /** @type {Set<string>} */
  const images = new Set();
  let grew = true;
  while (grew) {
    grew = false;
    for (const [name, values] of declared) {
      if (images.has(name)) continue;
      const isImage = values.some(
        (value) =>
          /(?:gradient|url)\(/.test(value) ||
          [...value.matchAll(/var\((--[\w-]+)/g)].some((match) =>
            images.has(match[1]),
          ),
      );
      if (isImage) {
        images.add(name);
        grew = true;
      }
    }
  }
  return [...images].sort((left, right) =>
    left < right ? -1 : left > right ? 1 : 0,
  );
}

/**
 * @param {readonly string[]} names
 * @returns {string} The JSON file that ships `names`.
 */
export function renderDesignVariables(names) {
  return `${JSON.stringify(names, null, 2)}\n`;
}

/**
 * @param {readonly string[]} shipped The variables the plugin ships.
 * @param {readonly string[]} computed The variables of the workspace.
 * @returns {string[]} Where the shipped list differs from the workspace, with the command that rewrites it.
 */
export function designVariablesDrift(
  shipped,
  computed,
  file = "design-variables.json",
) {
  const missing = computed.filter((name) => !shipped.includes(name));
  const stale = shipped.filter((name) => !computed.includes(name));
  if (missing.length === 0 && stale.length === 0) return [];
  const parts = [
    missing.length ? `missing ${missing.join(", ")}` : "",
    stale.length ? `stale ${stale.join(", ")}` : "",
  ].filter(Boolean);
  return [
    `the design variables the lint ships differ from the DMS default design, Tailwind and Nuxt UI (${parts.join("; ")}): run \`${REWRITE_COMMAND}\` to rewrite packages/dms-eslint-plugin/src/${file}`,
  ];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const names = await computeDesignVariables();
  const images = await computeImageVariables();
  if (process.argv.includes("--write")) {
    writeFileSync(SHIPPED, renderDesignVariables(names));
    writeFileSync(SHIPPED_IMAGES, renderDesignVariables(images));
  } else {
    /** @type {unknown} */
    const shipped = JSON.parse(readFileSync(SHIPPED, "utf8"));
    if (!isNames(shipped))
      throw new Error("design-variables.json is no list of names");
    const drift = designVariablesDrift(shipped, names);
    /** @type {unknown} */
    const shippedImages = JSON.parse(readFileSync(SHIPPED_IMAGES, "utf8"));
    if (!isNames(shippedImages))
      throw new Error("design-image-variables.json is no list of names");
    drift.push(
      ...designVariablesDrift(
        shippedImages,
        images,
        "design-image-variables.json",
      ),
    );
    if (drift.length) {
      console.error(drift.join("\n"));
      process.exitCode = 1;
    }
  }
}
