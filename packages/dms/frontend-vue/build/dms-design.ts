import {
  existsSync,
  type FSWatcher,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  watch,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  COMPONENT_ATOMS,
  compileDesign,
  type CompiledDesign,
  type DesignEnvelope,
  DesignError,
  type DesignIssue,
  dmsDefaultDesign,
  type DmsDefaultDesign,
  readDesign,
  SETTING_STEPS,
  SKETCH_ALIASES,
  THEME_FILE,
} from "@antelopejs/dms-design";
import { type Connect, normalizePath, searchForWorkspaceRoot } from "vite";
import {
  refuseLinksOut,
  servedFile,
  stylesheetUrl,
} from "./dms-design-serving.ts";
import type { DmsVitePluginEntry } from "#dms/frontend-build";
import { fontFaces } from "./dms-design-faces.ts";
import {
  reportDraftChange,
  serveDesignDrafts,
  watchDrafts,
} from "./dms-design-drafts.ts";

type VitePlugin = Extract<DmsVitePluginEntry, { name: string }>;

const DESIGN_DIRECTORY = "design";
const SERVED_FOLDERS = ["brand", "fonts"] as const;
const LOGO_SLOTS = ["default", "collapsed", "favicon", "email"] as const;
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
const CREATION_MARKER = "dms-design-created";
const NOT_A_STYLESHEET = /(?:^|&)(?:raw|url)(?:[&=]|$)/u;
const EMITTED_FILE_URL = "?url&no-inline";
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

type LogoSlot = (typeof LOGO_SLOTS)[number];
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

/** How a build uses the design: whether it is a preview, and whether it inlines the logos. */
interface Mode {
  readonly preview: boolean;
  readonly inline: boolean;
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
    ["ui", JSON.stringify(compiled.ui)],
    ["atoms", JSON.stringify(Object.fromEntries(COMPONENT_ATOMS))],
    ["settingSteps", JSON.stringify(SETTING_STEPS)],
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
  const faces =
    root === undefined
      ? ""
      : fontFaces(root, project, issues, (name) =>
          stylesheetUrl(servedFile(root, `fonts/${name}`)),
        );
  if (issues.length > 0) throw new DesignError(issues);
  return {
    stylesheet: `${faces}${htmlSafeCss(`${compiled.tailwindTheme}\n${compiled.css}`)}`,
    design: designModule(compiled, project?.envelope.brand, logos, mode),
    resolved: `export default ${JSON.stringify(compiled.resolved)};\n`,
    public: `export default ${JSON.stringify({
      variables: compiled.publicVariables.map(({ name }) => name),
      aliases: Object.fromEntries(SKETCH_ALIASES),
    })};\n`,
  };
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

/** What {@link folderWatch} asks of the context of a build hook. */
interface WatchContext {
  addWatchFile(file: string): void;
  readonly environment: { readonly logger: { warn(message: string): void } };
}

/** The watch {@link folderWatch} gives a plugin. */
interface FolderWatch {
  /** Makes the build in `context` watch the folder, one that does not exist yet included. */
  readonly add: (context: WatchContext) => void;
  /** Ends the watch for the folder's creation or removal until a build adds it again. */
  readonly pause: () => void;
  /** Ends the watch for the folder's creation or removal and removes its marker. */
  readonly close: () => void;
}

/**
 * The watch of a `directory` for a watching build, one that does not exist yet
 * included.
 *
 * The build also watches a marker file in a folder of its own in the system's
 * temporary folder. A watch of the parent folder of `directory` writes the
 * marker each time `directory` appears or goes away after the build added it,
 * since a bundler can lose the watch of a folder deleted while it rebuilds, as
 * rolldown does on Windows. A failure of the watch or the write goes to the
 * logger of the build as a warning and ends that watch too.
 */
function folderWatch(directory: string): FolderWatch {
  let marker: string | undefined;
  let watcher: FSWatcher | undefined;
  let warn: ((message: string) => void) | undefined;
  let existed = false;
  const stop = (): void => {
    watcher?.close();
    watcher = undefined;
  };
  const failed = (error: Error): void => {
    stop();
    warn?.(`${directory} is not watched: ${error.message}`);
  };
  const attempt = (action: () => void): void => {
    try {
      action();
    } catch (error) {
      failed(error instanceof Error ? error : new Error(String(error)));
    }
  };
  const changed = (file: string): void => {
    const exists = existsSync(directory);
    if (exists === existed) return;
    existed = exists;
    attempt(() => writeFileSync(file, String(Date.now())));
  };
  const add = (context: WatchContext): void => {
    context.addWatchFile(directory);
    existed = existsSync(directory);
    const { logger } = context.environment;
    warn = (message) => logger.warn(message);
    attempt(() => {
      if (marker === undefined) {
        const file = join(
          mkdtempSync(join(tmpdir(), "dms-design-created-")),
          CREATION_MARKER,
        );
        writeFileSync(file, "");
        marker = file;
      }
      context.addWatchFile(marker);
      if (watcher !== undefined) return;
      const file = marker;
      watcher = watch(dirname(directory), { persistent: false }, () => {
        changed(file);
      });
      watcher.on("error", failed);
      changed(file);
    });
  };
  const close = (): void => {
    stop();
    if (marker === undefined) return;
    rmSync(dirname(marker), { recursive: true, force: true });
    marker = undefined;
  };
  return { add, pause: stop, close };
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
      : [graph.getModuleById(`\0${MODULES[output]}`)].filter(
          (module) => module !== undefined,
        ),
  );
}

function compiledCode(compiled: Compiled | undefined, output: Output) {
  return compiled instanceof Error
    ? `error: ${compiled.message}`
    : compiled?.[output];
}

/** Serves the files of `design/brand/` and `design/fonts/` that stay in their folder, and the mockups' drafts. */
function serveDesignFiles(
  served: readonly string[],
  projectRoot: string,
  server: { readonly config: { readonly base: string } },
): Connect.NextHandleFunction {
  const { base } = server.config;
  const refuse = refuseLinksOut(served, base);
  const drafts = serveDesignDrafts(projectRoot, base);
  return (request, response, next) =>
    refuse(request, response, () => drafts(request, response, next));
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
 *   settingSteps, brand, preview }` by default, the atoms a design system
 *   tunes and their steps for the editor, which runs no package code of its
 *   own, the brand's logos as URLs (inlined as `data:` URLs in a watching
 *   build, whose files no server serves), `virtual:dms-design/resolved` exports the
 *   resolved values `{ light, dark }`, and `virtual:dms-design/public` the
 *   vocabulary of sketches `{ variables, aliases }`: the names of the public
 *   variables and the `--sketch-*` alias of each it keeps for older sketches.
 * - The development server serves the files of `design/brand/` and
 *   `design/fonts/` whose real path stays in their folder, and no other file
 *   of `design/`.
 * - A watching build, such as the e-mail bundle the development dashboard
 *   renders, watches `design/`, one created after it started, or deleted and
 *   created again, included, and compiles it again when one of its files
 *   changes.
 * - The development server keeps watching `design/` once it is deleted, so a
 *   `design/` created again updates the outputs.
 * - On a change to a file of a mockup's design draft
 *   (`mockups/<name>/design-draft/`), made by any process, the development
 *   server sends `dms:design-draft-changed` with the mockup's name.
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
  const folder = folderWatch(directory);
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
      folder.pause();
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
    closeWatcher: folder.close,
    configureServer(server) {
      server.watcher.add(directory);
      watchDrafts(server.watcher, projectRoot);
      server.watcher.on("unlinkDir", (path) => {
        if (normalizePath(path) === designPath) server.watcher.add(directory);
      });
      server.middlewares.use(serveDesignFiles(served, projectRoot, server));
    },
    resolveId(id) {
      return OUTPUT_OF.has(`\0${id}`) ? `\0${id}` : undefined;
    },
    load(id) {
      const [path, query = ""] = id.split("?", 2);
      const output = OUTPUT_OF.get(id);
      const reads =
        output !== undefined ||
        (path === STYLESHEET && !NOT_A_STYLESHEET.test(query));
      if (reads && building && watching) folder.add(this);
      if (output !== undefined) return code(output);
      return reads ? stylesheetWithTokens(writeTokens()) : undefined;
    },
    watchChange(id) {
      if (building && watching && designFile(designPath, id) !== undefined)
        compiled = undefined;
    },
    hotUpdate({ file, timestamp, modules }) {
      if (reportDraftChange(this.environment, projectRoot, file)) return;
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
