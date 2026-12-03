import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  chromeCss,
  COMPONENT_ATOMS,
  compileDesign,
  type CompiledDesign,
  type DesignEnvelope,
  DesignError,
  type DesignIssue,
  dmsDefaultDesign,
  type DmsDefaultDesign,
  type DesignSource,
  type FaceWeights,
  FONT_SUBSET_NAMES,
  FONT_SUBSETS,
  type FontSubset,
  googleFontFace,
  HOSTED_FONTS,
  leadingFontFamilies,
  readDesign,
  SETTING_STEPS,
  SKETCH_ALIASES,
  THEME_FILE,
} from "@antelopejs/dms-design";
import { type Connect, normalizePath, searchForWorkspaceRoot } from "vite";
import type { DmsVitePluginEntry } from "#dms/frontend-build";

type VitePlugin = Extract<DmsVitePluginEntry, { name: string }>;

const DESIGN_DIRECTORY = "design";
const SERVED_FOLDERS = ["brand", "fonts"] as const;
const LOGO_SLOTS = ["default", "collapsed", "favicon", "email"] as const;
const FONT_STYLES = ["normal", "italic"] as const;
const DESIGN_MODULE = "virtual:dms-design";
const RESOLVED_MODULE = "virtual:dms-design/resolved";
const PUBLIC_MODULE = "virtual:dms-design/public";
const DESIGN_CHANGED = "dms:design-changed";
const STYLESHEET = normalizePath(
  realpathSync(
    fileURLToPath(
      new URL("../layers/dms-layout/app/assets/css/main.css", import.meta.url),
    ),
  ),
);
const TOKENS_MARKER = "/* @dms-design-tokens */";
const TOKENS_STYLESHEET = "dms-design.css";
const NOT_A_STYLESHEET = /(?:^|&)(?:raw|url)(?:[&=]|$)/u;
const EMITTED_FILE_URL = "?url&no-inline";
const UNSERVABLE = /["#?\\\p{Cc}]/u;
const FS_PREFIX = "/@fs/";
const IGNORES_CASE = existsSync(STYLESHEET.toUpperCase());

type LogoSlot = (typeof LOGO_SLOTS)[number];
type FontStyle = (typeof FONT_STYLES)[number];
type Logo = NonNullable<NonNullable<DesignEnvelope["brand"]>["logo"]>;

interface LogoFiles {
  readonly light: string;
  readonly dark?: string;
}

interface Outputs {
  readonly stylesheet: string;
  readonly design: string;
  readonly resolved: string;
  readonly public: string;
}

type Output = keyof Outputs;

type ModuleOutput = Exclude<Output, "stylesheet">;

const MODULES: Readonly<Record<ModuleOutput, string>> = {
  design: DESIGN_MODULE,
  resolved: RESOLVED_MODULE,
  public: PUBLIC_MODULE,
};

const MODULE_OUTPUTS: readonly ModuleOutput[] = [
  "design",
  "resolved",
  "public",
];

const OUTPUTS: readonly Output[] = ["stylesheet", ...MODULE_OUTPUTS];

const OUTPUT_OF: ReadonlyMap<string, ModuleOutput> = new Map(
  MODULE_OUTPUTS.map((output) => [`\0${MODULES[output]}`, output]),
);

type Compiled = Outputs | Error;

type Served = { readonly file: string } | { readonly problem: string };

function isInside(directory: string, path: string): boolean {
  const fromDirectory = relative(directory, path);
  return (
    fromDirectory !== "" &&
    fromDirectory !== ".." &&
    !fromDirectory.startsWith(`..${sep}`) &&
    !isAbsolute(fromDirectory)
  );
}

function requestedPath(url: string, base: string): string | undefined {
  let pathname: string;
  try {
    pathname = decodeURI(new URL(url, "http://localhost").pathname);
  } catch {
    return undefined;
  }
  const path = pathname.startsWith(base)
    ? `/${pathname.slice(base.length)}`
    : pathname;
  return path.startsWith(FS_PREFIX) ? path.slice(FS_PREFIX.length - 1) : path;
}

function isOnDiskInside(directory: string, path: string): boolean {
  return IGNORES_CASE
    ? isInside(directory.toLowerCase(), path.toLowerCase())
    : isInside(directory, path);
}

function leavesItsFolder(folders: readonly string[], request: string): boolean {
  const file = resolve(request);
  const folder = folders.find((candidate) => isOnDiskInside(candidate, file));
  if (folder === undefined) return false;
  try {
    return !isOnDiskInside(folder, realpathSync(file));
  } catch (error) {
    return !(
      error instanceof Error &&
      "code" in error &&
      error.code === "ENOENT"
    );
  }
}

function refuseLinksOut(
  folders: readonly string[],
  base: string,
): Connect.NextHandleFunction {
  return (request, response, next) => {
    const file =
      request.url === undefined ? undefined : requestedPath(request.url, base);
    if (file !== undefined && leavesItsFolder(folders, file)) {
      response.statusCode = 403;
      response.end();
      return;
    }
    next();
  };
}

function servedFile(root: string, path: string): Served {
  const file = join(root, path);
  if (!existsSync(file)) return { problem: "does not exist" };
  const real = realpathSync(file);
  const folder = path.slice(0, path.indexOf("/"));
  if (!isInside(join(root, folder), real)) {
    return { problem: `leads out of ${folder}/ through a link` };
  }
  if (!statSync(real).isFile()) return { problem: "is not a file" };
  const served = normalizePath(real);
  return UNSERVABLE.test(served)
    ? {
        problem:
          'has a ", #, ?, \\ or control character in its real path, which a URL cannot hold',
      }
    : { file: served };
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
    const file = (scheme: keyof LogoFiles): string | undefined => {
      const path = paths[scheme];
      if (path === undefined) return undefined;
      const served = servedFile(root, path);
      if ("file" in served) return served.file;
      issues.push({
        file: THEME_FILE,
        path: `brand.logo.${slot}.${scheme}`,
        message: served.problem,
      });
      return undefined;
    };
    const light = file("light");
    const dark = file("dark");
    if (light !== undefined) {
      logos[slot] = dark === undefined ? { light } : { light, dark };
    }
  }
  return logos;
}

function fontFace(
  family: string,
  [from, to]: FaceWeights,
  style: FontStyle,
  subset: FontSubset,
  file: string,
): string {
  return [
    "@font-face {",
    `  font-family: "${family}";`,
    `  font-style: ${style};`,
    `  font-weight: ${from === to ? from : `${from} ${to}`};`,
    "  font-display: swap;",
    `  src: url("${file}") format("woff2");`,
    `  unicode-range: ${FONT_SUBSETS[subset]};`,
    "}",
  ].join("\n");
}

interface FaceFile {
  readonly family: string;
  readonly weights: FaceWeights;
  readonly style: FontStyle;
  readonly subset: FontSubset;
  readonly name: string;
}

function hostedFaceFiles(present: ReadonlySet<string>): FaceFile[] {
  return HOSTED_FONTS.flatMap((font) =>
    FONT_STYLES.filter((style) => style === "normal" || font.italic).flatMap(
      (style) =>
        FONT_SUBSET_NAMES.map((subset) => ({
          family: font.family,
          weights: font.weights,
          style,
          subset,
          name: `${font.packageName}-${font.version}-${subset}-wght-${style}.woff2`,
        })).filter(({ name }) => present.has(name)),
    ),
  );
}

function googleFaceFiles(
  present: ReadonlySet<string>,
  project: DesignSource | undefined,
): FaceFile[] {
  const families = new Map(
    leadingFontFamilies(project).map(({ family }) => [
      family.toLowerCase(),
      family,
    ]),
  );
  return [...families.values()].flatMap((family) =>
    [...present].sort().flatMap((name) => {
      const face = googleFontFace(family, name);
      return face === undefined
        ? []
        : [{ family, ...face, style: "normal" as const, name }];
    }),
  );
}

function fontFaces(
  root: string,
  project: DesignSource | undefined,
  issues: DesignIssue[],
): string {
  const directory = join(root, "fonts");
  if (!existsSync(directory)) return "";
  const present = new Set(readdirSync(directory));
  const rules = [
    ...hostedFaceFiles(present),
    ...googleFaceFiles(present, project),
  ].flatMap(({ family, weights, style, subset, name }) => {
    const served = servedFile(root, `fonts/${name}`);
    if ("file" in served) {
      return [fontFace(family, weights, style, subset, served.file)];
    }
    issues.push({ file: `fonts/${name}`, message: served.problem });
    return [];
  });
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
    ["ui", JSON.stringify(compiled.ui)],
    ["atoms", JSON.stringify(Object.fromEntries(COMPONENT_ATOMS))],
    ["settingSteps", JSON.stringify(SETTING_STEPS)],
    ["brand", brandCode],
  ]);
  const lines = [...imports].map(
    ([file, name]) =>
      `import ${name} from ${JSON.stringify(`${file}${EMITTED_FILE_URL}`)};`,
  );
  return [...lines, `export default ${design};`, ""].join("\n");
}

function htmlSafeCss(css: string): string {
  return css.replaceAll("<", "\\3c ");
}

function compileOutputs(directory: string, dms: DmsDefaultDesign): Outputs {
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
  const faces = root === undefined ? "" : fontFaces(root, project, issues);
  if (issues.length > 0) throw new DesignError(issues);
  return {
    stylesheet: `${faces}${htmlSafeCss(`${compiled.tailwindTheme}\n${compiled.css}${chromeCss(dms)}`)}`,
    design: designModule(compiled, project?.envelope.brand, logos),
    resolved: `export default ${JSON.stringify(compiled.resolved)};\n`,
    public: `export default ${JSON.stringify({
      variables: compiled.publicVariables.map(({ name }) => name),
      aliases: Object.fromEntries(SKETCH_ALIASES),
    })};\n`,
  };
}

function compiledCode(compiled: Compiled | undefined, output: Output) {
  return compiled instanceof Error
    ? `error: ${compiled.message}`
    : compiled?.[output];
}

/**
 * The design system of the project at `projectRoot`, for the dashboard: the
 * DMS default with the project's `design/` laid over it, read in place, with
 * nothing written into the project.
 *
 * - The layout's `main.css` imports, in place of its `@dms-design-tokens`
 *   marker, a stylesheet the plugin writes into Vite's cache folder: the
 *   `@font-face` rules of the hosted fonts in `design/fonts/`, the Tailwind
 *   `@theme reference` block that gives the design's palettes, fonts and text
 *   steps their utility classes, and the compiled CSS. Tailwind, which runs
 *   first, compiles them, and compiles again when that file changes on disk.
 * - `virtual:dms-design` exports `{ uiColors, inputRoles, ui, atoms,
 *   settingSteps, brand }` by default, the atoms a design system tunes and
 *   their steps for the editor, which runs no package code of its own,
 *   the brand's logos as URLs, `virtual:dms-design/resolved` exports the
 *   resolved values `{ light, dark }`, and `virtual:dms-design/public` the
 *   vocabulary of sketches `{ variables, aliases }`: the names of the public
 *   variables and the `--sketch-*` alias of each it keeps for older sketches.
 * - The development server serves the files of `design/brand/` and
 *   `design/fonts/` whose real path stays in their folder, and no other file
 *   of `design/`.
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
  let tokensFile: string | undefined;
  let compiled: Compiled | undefined;
  let compiledAt: number | undefined;
  let changed: readonly Output[] = [];
  let served: string[] = [];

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
    return compiled[output];
  };
  const writeTokens = (): string => {
    if (tokensFile === undefined) {
      throw new Error(
        "the design tokens are read before Vite resolved its config",
      );
    }
    const css = code("stylesheet");
    if (!existsSync(tokensFile) || readFileSync(tokensFile, "utf8") !== css) {
      mkdirSync(dirname(tokensFile), { recursive: true });
      writeFileSync(tokensFile, css);
    }
    return tokensFile;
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
      served = SERVED_FOLDERS.map((folder) => join(root, folder));
      const allow =
        config.server?.fs?.allow === undefined
          ? [searchForWorkspaceRoot(config.root ?? process.cwd()), ...served]
          : served;
      return { server: { fs: { allow } } };
    },
    configResolved(config) {
      tokensFile = normalizePath(join(config.cacheDir, TOKENS_STYLESHEET));
    },
    configureServer(server) {
      server.watcher.add(directory);
      server.middlewares.use(refuseLinksOut(served, server.config.base));
    },
    resolveId(id) {
      return OUTPUT_OF.has(`\0${id}`) ? `\0${id}` : undefined;
    },
    load(id) {
      const output = OUTPUT_OF.get(id);
      if (output !== undefined) return code(output);
      const [path, query = ""] = id.split("?", 2);
      if (path !== STYLESHEET || NOT_A_STYLESHEET.test(query)) return undefined;
      const source = readFileSync(STYLESHEET, "utf8");
      if (!source.includes(TOKENS_MARKER)) {
        throw new Error(
          `${STYLESHEET} has no ${TOKENS_MARKER}, where the design tokens go`,
        );
      }
      const tokens = `@import ${JSON.stringify(writeTokens())};`;
      return { code: source.replace(TOKENS_MARKER, () => tokens), map: null };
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
        output === "stylesheet"
          ? [...(graph.getModulesByFile(STYLESHEET) ?? [])]
          : [graph.getModuleById(`\0${MODULES[output]}`)].filter(
              (module) => module !== undefined,
            ),
      );
      for (const module of stale) graph.invalidateModule(module);
      if (this.environment.name === "client") {
        this.environment.hot.send({
          type: "custom",
          event: DESIGN_CHANGED,
          data: { file: changedFile },
        });
      }
      return [...modules, ...stale];
    },
  };
}
