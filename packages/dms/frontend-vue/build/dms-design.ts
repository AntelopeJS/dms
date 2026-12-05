import {
  type Dirent,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import {
  dirname,
  extname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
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
import { type Connect, normalizePath, searchForWorkspaceRoot } from "vite";
import type { DmsVitePluginEntry } from "#dms/frontend-build";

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
const TOKENS_MARKER = "/* @dms-design-tokens */";
const TOKENS_STYLESHEET = "dms-design.css";
const NOT_A_STYLESHEET = /(?:^|&)(?:raw|url)(?:[&=]|$)/u;
const EMITTED_FILE_URL = "?url&no-inline";
const UNSERVABLE = /["#?\\\p{Cc}]/u;
const INLINE_LOGO_LIMIT = 512 * 1024;
const IMAGE_TYPES = new Map([
  [".avif", "image/avif"],
  [".gif", "image/gif"],
  [".jpeg", "image/jpeg"],
  [".jpg", "image/jpeg"],
  [".png", "image/png"],
  [".svg", "image/svg+xml"],
  [".webp", "image/webp"],
]);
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
}

type Output = keyof Outputs;

const OUTPUTS: readonly Output[] = ["stylesheet", "design", "resolved"];

type Compiled = Outputs | Error;

/** How a build uses the design: whether it is a preview, and whether it inlines the logos. */
interface Mode {
  readonly preview: boolean;
  readonly inline: boolean;
}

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
          const served = servedFile(root, `fonts/${name}`);
          if ("file" in served)
            return [fontFace(font, style, subset, served.file)];
          issues.push({ file: `fonts/${name}`, message: served.problem });
          return [];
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

function inlined(file: string): string | undefined {
  const type = IMAGE_TYPES.get(extname(file).toLowerCase());
  if (type === undefined) return undefined;
  const { size } = statSync(file);
  if (size > INLINE_LOGO_LIMIT) {
    console.warn(
      `[dms-design] ${file} is ${Math.ceil(size / 1024)} KB, over the ${INLINE_LOGO_LIMIT / 1024} KB a development e-mail inlines: the e-mail leaves it out`,
    );
    return JSON.stringify("");
  }
  return JSON.stringify(
    `data:${type};base64,${readFileSync(file).toString("base64")}`,
  );
}

function designModule(
  compiled: CompiledDesign,
  brand: DesignEnvelope["brand"],
  logos: Partial<Record<LogoSlot, LogoFiles>>,
  mode: Mode,
): string {
  const imports = new Map<string, string>();
  const url = (file: string): string => {
    const inline = mode.inline ? inlined(file) : undefined;
    if (inline !== undefined) return inline;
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
    ["preview", JSON.stringify(mode.preview)],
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

function compileOutputs(
  directory: string,
  dms: DmsDefaultDesign,
  mode: Mode,
): Outputs {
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
  return {
    stylesheet: `${faces}${htmlSafeCss(`${compiled.tailwindTheme}\n${compiled.css}`)}`,
    design: designModule(compiled, project?.envelope.brand, logos, mode),
    resolved: `export default ${JSON.stringify(compiled.resolved)};\n`,
  };
}

/**
 * Every file of `design/` a watching build rebuilds on: linked folders are
 * not followed, and a folder it cannot read is skipped.
 */
function designFiles(directory: string): string[] {
  let entries: Dirent[];
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return designFiles(path);
    return entry.isFile() ? [path] : [];
  });
}

/** The folders of the `design/` folder of `projectRoot` the development server serves, by their real path. */
function servedFolders(directory: string, projectRoot: string): string[] {
  const root = existsSync(directory)
    ? realpathSync(directory)
    : join(realpathSync(projectRoot), DESIGN_DIRECTORY);
  return SERVED_FOLDERS.map((folder) => join(root, folder));
}

/**
 * The `served` folders the development server may serve, and the workspace
 * root when the config allows nothing else, as Vite would.
 */
function servedAllowList(
  config: {
    readonly root?: string;
    readonly server?: { readonly fs?: { readonly allow?: readonly string[] } };
  },
  served: string[],
): string[] {
  return config.server?.fs?.allow === undefined
    ? [searchForWorkspaceRoot(config.root ?? process.cwd()), ...served]
    : served;
}

/** The layout's `main.css` with the import of `tokensFile` at its marker. */
function stylesheetWithTokens(tokensFile: string) {
  const source = readFileSync(STYLESHEET, "utf8");
  if (!source.includes(TOKENS_MARKER)) {
    throw new Error(
      `${STYLESHEET} has no ${TOKENS_MARKER}, where the design tokens go`,
    );
  }
  const tokens = `@import ${JSON.stringify(tokensFile)};`;
  return { code: source.replace(TOKENS_MARKER, () => tokens), map: null };
}

/** `file` relative to the `design/` folder at `designPath`, or undefined outside it. */
function designFile(designPath: string, file: string): string | undefined {
  const path = normalizePath(file);
  return path.startsWith(`${designPath}/`)
    ? path.slice(designPath.length + 1)
    : undefined;
}

/** The module lookups of a Vite environment's module graph that {@link staleModules} reads. */
interface ModuleLookup<Module> {
  getModulesByFile(file: string): Set<Module> | undefined;
  getModuleById(id: string): Module | undefined;
}

/** The modules of `graph` that read one of the `changed` outputs. */
function staleModules<Module>(
  graph: ModuleLookup<Module>,
  changed: readonly Output[],
): Module[] {
  return changed.flatMap((output) =>
    output === "stylesheet"
      ? [...(graph.getModulesByFile(STYLESHEET) ?? [])]
      : [
          graph.getModuleById(
            `\0${output === "design" ? DESIGN_MODULE : RESOLVED_MODULE}`,
          ),
        ].filter((module) => module !== undefined),
  );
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
 * - `virtual:dms-design` exports `{ uiColors, inputRoles, brand, preview }` by
 *   default, the brand's logos as URLs (inlined as `data:` URLs in a watching
 *   build, whose files no server serves), and `virtual:dms-design/resolved` exports the
 *   resolved values `{ light, dark }`.
 * - The development server serves the files of `design/brand/` and
 *   `design/fonts/` whose real path stays in their folder, and no other file
 *   of `design/`.
 * - A watching build, such as the e-mail bundle the development dashboard
 *   renders, watches every file of `design/` and compiles it again when one
 *   changes.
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
  let building = false;
  let watching = false;
  let mode: Mode = { preview: true, inline: false };
  let served: string[] = [];

  const compile = (): Compiled => {
    try {
      return compileOutputs(directory, dms, mode);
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

  return {
    name: "dms-design",
    enforce: "pre",
    config(config, { command }) {
      building = command === "build";
      if (command !== "serve") return;
      served = servedFolders(directory, projectRoot);
      return {
        server: { fs: { allow: servedAllowList(config, served) } },
      };
    },
    buildStart() {
      watching = this.meta.watchMode;
      mode = {
        preview: !building || watching,
        inline: building && watching,
      };
      compiled = undefined;
      compiledAt = undefined;
    },
    configResolved(config) {
      tokensFile = normalizePath(join(config.cacheDir, TOKENS_STYLESHEET));
    },
    configureServer(server) {
      server.watcher.add(directory);
      server.middlewares.use(refuseLinksOut(served, server.config.base));
    },
    resolveId(id) {
      return id === DESIGN_MODULE || id === RESOLVED_MODULE
        ? `\0${id}`
        : undefined;
    },
    load(id) {
      const [path, query = ""] = id.split("?", 2);
      const reads =
        id === `\0${DESIGN_MODULE}` ||
        id === `\0${RESOLVED_MODULE}` ||
        (path === STYLESHEET && !NOT_A_STYLESHEET.test(query));
      if (reads && building && watching) {
        for (const file of designFiles(directory)) this.addWatchFile(file);
      }
      if (id === `\0${DESIGN_MODULE}`) return code("design");
      if (id === `\0${RESOLVED_MODULE}`) return code("resolved");
      return reads ? stylesheetWithTokens(writeTokens()) : undefined;
    },
    watchChange(id) {
      if (building && watching && designFile(designPath, id) !== undefined)
        compiled = undefined;
    },
    hotUpdate({ file, timestamp, modules }) {
      const changedFile = designFile(designPath, file);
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
      const stale = staleModules(graph, changed);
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
