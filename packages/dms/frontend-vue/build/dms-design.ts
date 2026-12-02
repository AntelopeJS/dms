import { existsSync, readdirSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  compileDesign,
  type CompiledDesign,
  type DesignEnvelope,
  DesignError,
  type DesignIssue,
  dmsDefaultDesign,
  type DmsDefaultDesign,
  FONT_SUBSET_NAMES,
  FONT_SUBSETS,
  type FontSubset,
  HOSTED_FONTS,
  type HostedFont,
  readDesign,
  THEME_FILE,
} from "@antelopejs/dms-design";
import { normalizePath, searchForWorkspaceRoot } from "vite";
import type { DmsVitePluginEntry } from "#dms/frontend-build";
import type { DmsDesignChange } from "../layers/dms-layout/app/build/types/dms-design";

type VitePlugin = Extract<DmsVitePluginEntry, { name: string }>;

const DESIGN_DIRECTORY = "design";
const SERVED_FOLDERS = ["brand", "fonts"] as const;
const LOGO_SLOTS = ["default", "collapsed", "favicon", "email"] as const;
const FONT_STYLES = ["normal", "italic"] as const;
const DESIGN_MODULE = "virtual:dms-design";
const RESOLVED_MODULE = "virtual:dms-design/resolved";
const DESIGN_CHANGED = "dms:design-changed";
const STYLESHEET = normalizePath(
  realpathSync(
    fileURLToPath(
      new URL("../layers/dms-layout/app/assets/css/main.css", import.meta.url),
    ),
  ),
);
const OUTPUTS = [STYLESHEET, DESIGN_MODULE, RESOLVED_MODULE] as const;
const NOT_A_STYLESHEET = /(?:^|&)(?:raw|url)(?:[&=]|$)/u;
const UNSERVABLE = /["#?\\\p{Cc}]/u;

type Output = (typeof OUTPUTS)[number];
type LogoSlot = (typeof LOGO_SLOTS)[number];
type FontStyle = (typeof FONT_STYLES)[number];
type Logo = NonNullable<NonNullable<DesignEnvelope["brand"]>["logo"]>;

/** A logo's files, as real paths under `design/brand/`. */
interface LogoFiles {
  readonly light: string;
  readonly dark?: string;
}

/** The code of each output, or the message of the error that stopped the compile. */
type Compiled = ReadonlyMap<Output, string> | Error;

function isInside(directory: string, path: string): boolean {
  const fromDirectory = relative(directory, path);
  return (
    fromDirectory !== "" &&
    fromDirectory !== ".." &&
    !fromDirectory.startsWith(`..${sep}`) &&
    !isAbsolute(fromDirectory)
  );
}

/**
 * The real path of a file of the design directory, `brand/…` or `fonts/…`,
 * as the dashboard serves it, or `undefined` once `issue` has said why it
 * cannot be served.
 */
function servedFile(
  root: string,
  path: string,
  issue: (message: string) => undefined,
): string | undefined {
  const file = join(root, path);
  if (!existsSync(file)) return issue("does not exist");
  const real = realpathSync(file);
  const folder = path.slice(0, path.indexOf("/"));
  if (!isInside(join(root, folder), real)) {
    return issue(`leads out of ${folder}/ through a link`);
  }
  if (!statSync(real).isFile()) return issue("is not a file");
  const served = normalizePath(real);
  return UNSERVABLE.test(served)
    ? issue(
        'has a ", #, ?, \\ or control character in its real path, which a URL cannot hold',
      )
    : served;
}

function servedLogos(
  root: string,
  logo: Logo,
  issues: DesignIssue[],
): Partial<Record<LogoSlot, LogoFiles>> {
  const logos: Partial<Record<LogoSlot, LogoFiles>> = {};
  for (const slot of LOGO_SLOTS) {
    const paths = logo[slot];
    if (paths === undefined) continue;
    const at = (scheme: keyof LogoFiles) => (message: string) => {
      issues.push({
        file: THEME_FILE,
        path: `brand.logo.${slot}.${scheme}`,
        message,
      });
      return undefined;
    };
    const light = servedFile(root, paths.light, at("light"));
    const dark =
      paths.dark === undefined
        ? undefined
        : servedFile(root, paths.dark, at("dark"));
    if (light !== undefined) {
      logos[slot] = dark === undefined ? { light } : { light, dark };
    }
  }
  return logos;
}

/** The `@font-face` rule of one file of a hosted font, as the builder wrote it in a theme stylesheet. */
function fontFace(
  font: HostedFont,
  style: FontStyle,
  subset: FontSubset,
  file: string,
): string {
  return [
    "@font-face {",
    `  font-family: "${font.family}";`,
    `  font-style: ${style};`,
    `  font-weight: ${font.weights[0]} ${font.weights[1]};`,
    "  font-display: swap;",
    `  src: url("${file}") format("woff2");`,
    `  unicode-range: ${FONT_SUBSETS[subset]};`,
    "}",
  ].join("\n");
}

/** One `@font-face` rule per file of a hosted font in `design/fonts/`, in catalog order. */
function fontFaces(root: string, issues: DesignIssue[]): string {
  const directory = join(root, "fonts");
  if (!existsSync(directory)) return "";
  const present = new Set(readdirSync(directory));
  const rules = HOSTED_FONTS.flatMap((font) =>
    FONT_STYLES.filter((style) => style === "normal" || font.italic).flatMap(
      (style) =>
        FONT_SUBSET_NAMES.flatMap((subset) => {
          const name = `${font.packageName}-${font.version}-${subset}-wght-${style}.woff2`;
          if (!present.has(name)) return [];
          const file = servedFile(root, `fonts/${name}`, (message) => {
            issues.push({ file: `fonts/${name}`, message });
            return undefined;
          });
          return file === undefined
            ? []
            : [fontFace(font, style, subset, file)];
        }),
    ),
  );
  return rules.length === 0 ? "" : `${rules.join("\n\n")}\n`;
}

function objectCode(
  fields: readonly (readonly [string, string | undefined])[],
): string {
  const entries = fields.flatMap(([key, code]) =>
    code === undefined ? [] : [`${JSON.stringify(key)}: ${code}`],
  );
  return `{ ${entries.join(", ")} }`;
}

function textCode(text: string | undefined): string | undefined {
  return text === undefined ? undefined : JSON.stringify(text);
}

/**
 * `virtual:dms-design`: the roles and the brand, each logo imported with
 * `?url&no-inline`, so Vite serves it in development and emits it as a file
 * in a build, never as a `data:` URL, which mail clients refuse.
 */
function designModule(
  compiled: CompiledDesign,
  brand: DesignEnvelope["brand"],
  logos: Partial<Record<LogoSlot, LogoFiles>>,
): string {
  const imports = new Map<string, string>();
  const url = (file: string): string => {
    const known = imports.get(file);
    if (known !== undefined) return known;
    const name = `logo${imports.size}`;
    imports.set(file, name);
    return name;
  };
  const logoCode = (files: LogoFiles | undefined): string | undefined =>
    files === undefined
      ? undefined
      : objectCode([
          ["light", url(files.light)],
          ["dark", files.dark === undefined ? undefined : url(files.dark)],
        ]);
  const logo = brand?.logo;
  const brandCode = objectCode([
    ["name", textCode(brand?.name)],
    [
      "logo",
      logo === undefined
        ? undefined
        : objectCode([
            ["alt", textCode(logo.alt)],
            ...LOGO_SLOTS.map((slot) => [slot, logoCode(logos[slot])] as const),
          ]),
    ],
  ]);
  const design = objectCode([
    ["uiColors", JSON.stringify(compiled.uiColors)],
    ["inputRoles", JSON.stringify(compiled.inputRoles)],
    ["brand", brandCode],
  ]);
  const lines = [...imports].map(
    ([file, name]) =>
      `import ${name} from ${JSON.stringify(`${file}?url&no-inline`)};`,
  );
  return [...lines, `export default ${design};`, ""].join("\n");
}

/**
 * Compiles the DMS default with the project's `design/` over it. The
 * stylesheet output escapes `<`, so a font name cannot close a `<style>`
 * that holds it.
 */
function compileOutputs(
  directory: string,
  dms: DmsDefaultDesign,
): ReadonlyMap<Output, string> {
  const project = readDesign(directory);
  const compiled = compileDesign(
    project === undefined ? dms.sources : [...dms.sources, project],
    dms,
  );
  const root = existsSync(directory) ? realpathSync(directory) : undefined;
  const issues: DesignIssue[] = [];
  const logo = project?.envelope.brand?.logo;
  const logos =
    root === undefined || logo === undefined
      ? {}
      : servedLogos(root, logo, issues);
  const faces = root === undefined ? "" : fontFaces(root, issues);
  if (issues.length > 0) throw new DesignError(issues);
  return new Map<Output, string>([
    [
      STYLESHEET,
      `${faces}${`${compiled.tailwindTheme}\n${compiled.css}`.replaceAll("<", "\\3c ")}`,
    ],
    [DESIGN_MODULE, designModule(compiled, project?.envelope.brand, logos)],
    [RESOLVED_MODULE, `export default ${JSON.stringify(compiled.resolved)};\n`],
  ]);
}

function compiledCode(compiled: Compiled | undefined, output: Output) {
  return compiled instanceof Error
    ? `error: ${compiled.message}`
    : compiled?.get(output);
}

/**
 * The design system of the project at `projectRoot`, for the dashboard: the
 * DMS default with the project's `design/` laid over it, read in place, with
 * nothing written into the project.
 *
 * - The compiled CSS ends the layout's `main.css`, as its token block, after
 *   the `@font-face` rules of the hosted fonts in `design/fonts/` and the
 *   Tailwind `@theme reference` block that gives the design's palettes,
 *   fonts and text steps their utility classes.
 * - `virtual:dms-design` exports `{ uiColors, inputRoles, brand }` by default,
 *   the brand's logos as URLs, and `virtual:dms-design/resolved` exports the
 *   resolved values `{ light, dark }`.
 * - The development server serves `design/brand/` and `design/fonts/`, and
 *   no other file of `design/`.
 * - On a change to a file of `design/`, the development server updates the
 *   outputs whose code changed and sends `dms:design-changed` with the file,
 *   before the updates themselves: a listener that reads the new values
 *   waits for the `vite:afterUpdate` that follows.
 *
 * A design system with a problem fails the outputs that read it, with every
 * issue its `DesignError` lists.
 */
export function dmsDesign(projectRoot: string): VitePlugin {
  const directory = join(projectRoot, DESIGN_DIRECTORY);
  const designPath = normalizePath(directory);
  const dms = dmsDefaultDesign();
  let compiled: Compiled | undefined;
  let compiledAt: number | undefined;
  let changed: readonly Output[] = [];

  const compile = (): Compiled => {
    try {
      return compileOutputs(directory, dms);
    } catch (error) {
      return error instanceof Error ? error : new Error(String(error));
    }
  };
  const code = (output: Output): string => {
    compiled ??= compile();
    if (compiled instanceof Error) {
      throw new Error(
        `${directory} holds a design system the DMS cannot read:\n${compiled.message}`,
        { cause: compiled },
      );
    }
    return compiled.get(output) ?? "";
  };
  const designFile = (file: string): string | undefined => {
    const path = normalizePath(file);
    return path.startsWith(`${designPath}/`)
      ? path.slice(designPath.length + 1)
      : undefined;
  };

  return {
    name: "dms-design",
    enforce: "pre",
    config(config, { command }) {
      if (command !== "serve") return;
      const root = existsSync(directory)
        ? realpathSync(directory)
        : join(realpathSync(projectRoot), DESIGN_DIRECTORY);
      const served = SERVED_FOLDERS.map((folder) => join(root, folder));
      const allow =
        config.server?.fs?.allow === undefined
          ? [searchForWorkspaceRoot(config.root ?? process.cwd()), ...served]
          : served;
      return { server: { fs: { allow } } };
    },
    configureServer(server) {
      server.watcher.add(directory);
    },
    resolveId(id) {
      return id === DESIGN_MODULE || id === RESOLVED_MODULE
        ? `\0${id}`
        : undefined;
    },
    load(id) {
      if (id === `\0${DESIGN_MODULE}`) return code(DESIGN_MODULE);
      if (id === `\0${RESOLVED_MODULE}`) return code(RESOLVED_MODULE);
      return undefined;
    },
    transform(source, id) {
      const [path, query = ""] = id.split("?", 2);
      if (path !== STYLESHEET || NOT_A_STYLESHEET.test(query)) return undefined;
      return { code: `${source}\n${code(STYLESHEET)}`, map: null };
    },
    hotUpdate({ file, timestamp, modules }) {
      const changedFile = designFile(file);
      if (changedFile === undefined) return undefined;
      if (compiledAt !== timestamp) {
        const before = compiled;
        compiled = compile();
        compiledAt = timestamp;
        changed = OUTPUTS.filter(
          (output) =>
            compiledCode(before, output) !== compiledCode(compiled, output),
        );
      }
      const graph = this.environment.moduleGraph;
      const stale = changed.flatMap((output) =>
        output === STYLESHEET
          ? [...(graph.getModulesByFile(output) ?? [])]
          : [graph.getModuleById(`\0${output}`)].filter(
              (module) => module !== undefined,
            ),
      );
      for (const module of stale) graph.invalidateModule(module);
      if (this.environment.name === "client") {
        const data: DmsDesignChange = { file: changedFile };
        this.environment.hot.send({
          type: "custom",
          event: DESIGN_CHANGED,
          data,
        });
      }
      return [...modules, ...stale];
    },
  };
}
