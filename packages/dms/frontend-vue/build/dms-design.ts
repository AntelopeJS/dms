import {
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
  existsSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { normalizePath, searchForWorkspaceRoot } from "vite";
import type { DmsVitePluginEntry } from "#dms/frontend-build";
import { folderWatch } from "./dms-design-folder-watch.ts";
import { watchFolders } from "./dms-design-folders-watch.ts";
import {
  type Mode,
  MODULES,
  OUTPUT_OF,
  type Output,
  outputsCompiler,
  SETTINGS_CODE,
  SETTINGS_MODULE,
} from "./dms-design-outputs.ts";
import {
  serveDesignFiles,
  servedFolders,
  systemsDirectory,
} from "./dms-design-serving.ts";
import {
  DESIGN_DIRECTORY,
  isPlatformFile,
  platformFolder,
  PLATFORM_FILE,
  reportSystemChange,
  SYSTEMS_DIRECTORY,
  systemOfFile,
} from "./dms-design-systems.ts";

type VitePlugin = Extract<DmsVitePluginEntry, { name: string }>;

const DESIGN_CHANGED = "dms:design-changed";
const STYLESHEET = normalizePath(
  realpathSync(
    fileURLToPath(
      new URL("../layers/dms-layout/app/assets/css/main.css", import.meta.url),
    ),
  ),
);
const DESIGN_PACKAGE = "@antelopejs/dms-design";
/**
 * The CommonJS entry the layers value-import, named through the layer: the
 * dashboard's workspace installs `dms-design` under it only.
 */
const CSS_IMAGE_DEPENDENCY = `@antelopejs/dms-frontend-vue > ${DESIGN_PACKAGE}/css-image`;
const TOKENS_MARKER = "/* @dms-design-tokens */";
const TOKENS_STYLESHEET = "dms-design.css";
const NOT_A_STYLESHEET = /(?:^|&)(?:raw|url)(?:[&=]|$)/u;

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

/** `file` relative to the design folder at `designPath`, or undefined outside it. */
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
      : [graph.getModuleById(`\0${MODULES[output]}`)].filter(
          (module) => module !== undefined,
        ),
  );
}

/** Writes `css` to the stylesheet at `tokensFile`, unless it already holds it. */
function writeTokens(tokensFile: string | undefined, css: string): string {
  if (tokensFile === undefined) {
    throw new Error(
      "the design tokens are read before Vite resolved its config",
    );
  }
  if (!existsSync(tokensFile) || readFileSync(tokensFile, "utf8") !== css) {
    mkdirSync(dirname(tokensFile), { recursive: true });
    writeFileSync(tokensFile, css);
  }
  return tokensFile;
}

/**
 * `file` relative to the platform system's folder, or to the folder the
 * outputs were compiled from when the ★ has left it; `platform.json` for the
 * file that names the ★; undefined for a file that is none of them.
 */
function platformFile(
  projectRoot: string,
  compiledFrom: string,
  file: string,
): string | undefined {
  if (isPlatformFile(projectRoot, file)) return PLATFORM_FILE;
  if (systemOfFile(projectRoot, file) === undefined) return undefined;
  for (const { directory } of [
    platformFolder(projectRoot),
    { directory: compiledFrom },
  ]) {
    const relative = designFile(normalizePath(directory), file);
    if (relative !== undefined) return relative;
  }
  return undefined;
}

/**
 * The design system of the project at `projectRoot`, for the dashboard: the
 * DMS default with the folder of the platform (★) system laid over it, read in
 * place, with nothing written into the project. The ★ system is the one
 * `design-systems/platform.json` (`{ "platform": "<name>" }`) names, whose
 * folder is `design-systems/<name>/`; the file absent or invalid, a name no
 * folder of its own holds (a link is no folder of its own) or `default` make
 * it `design/`. Every file of the project is read again at each build and
 * each change, so a move of the ★ takes effect at once.
 *
 * - The layout's `main.css` imports, in place of its `@dms-design-tokens`
 *   marker, a stylesheet the plugin writes into Vite's cache folder: the
 *   `@font-face` rules of the hosted fonts in the ★ folder's `fonts/`, the
 *   Tailwind `@theme reference` block that gives the design's palettes, fonts
 *   and text steps their utility classes, the `dms` layer that keeps the
 *   Studio, whose `<html>` carries `data-dms-studio`, on the DMS default
 *   design system whatever the ★ system sets (see `studioStylesheet`), and the
 *   compiled CSS. Tailwind, which runs first, compiles them, and compiles
 *   again when that file changes on disk.
 * - `virtual:dms-design` exports `{ uiColors, colorModes, inputRoles, ui,
 *   brand, preview }` by default, the brand's logos as URLs (inlined as
 *   `data:` URLs in a watching build, whose files no server serves),
 *   `virtual:dms-design/settings` exports `{ atoms, settingSteps,
 *   settingChoices, presets }`, what any design system can tune, for the
 *   editor, `virtual:dms-design/resolved` exports the
 *   resolved values `{ light, dark }`, and `virtual:dms-design/public` the
 *   vocabulary of sketches `{ variables, aliases }`: the names of the public
 *   variables and the `--sketch-*` alias of each it keeps for older sketches.
 * - The development server pre-bundles `@antelopejs/dms-design/css-image` for
 *   the browser and lets Node load the package for the server render: linked
 *   from a checkout, its CommonJS build is outside `node_modules`, where Vite
 *   would take it for ES module sources.
 * - The development server serves the files of the ★ folder's `brand/` and
 *   `fonts/` whose real path stays in their folder, and no other file of it:
 *   it lets Vite serve `design/brand/`, `design/fonts/` and the project's
 *   `design-systems/`, and answers 403 for any file under `design-systems/`
 *   that is not a file of `<name>/brand/` or `<name>/fonts/` staying in it, so
 *   the ★ moved to a system created after the start needs no restart.
 * - The development server serves, for every design system (`default` being
 *   `design/`), `<base>@dms-design/systems/<name>/faces.css` and its
 *   `brand/<file>` and `fonts/<file>`: logo and font types only, no link.
 * - A watching build, such as the e-mail bundle the development dashboard
 *   renders, watches the ★ folder, one created after it started, or deleted
 *   and created again, included, and compiles it again when one of its files
 *   changes, or when `design-systems/platform.json` or a system's folder moves
 *   the ★.
 * - The development server keeps watching `design/` and `design-systems/`,
 *   once deleted or created after the start, so a folder created again
 *   updates the outputs, whatever it holds as it appears and whatever is
 *   written into it as it does.
 * - On a change to a file of the ★ folder, the development server updates the
 *   outputs whose code changed and sends `dms:design-changed` with the file,
 *   before the updates themselves: a listener that reads the new values
 *   waits for the `vite:afterUpdate` that follows. A change to
 *   `design-systems/platform.json` does the same, with the file `platform.json`
 *   and whether or not the outputs compile the same.
 * - On a change to a file of any design system's folder (`design/` being
 *   `default`), the development server sends `dms:design-system-changed` with
 *   `{ system }`, the system's name.
 *
 * A design system with a problem fails the outputs that read it, with every
 * issue its `DesignError` lists.
 */
export function dmsDesign(projectRoot: string): VitePlugin {
  const designPath = normalizePath(join(projectRoot, DESIGN_DIRECTORY));
  const systemsPath = normalizePath(join(projectRoot, SYSTEMS_DIRECTORY));
  const outputs = outputsCompiler(projectRoot);
  const platform = folderWatch();
  const systems = folderWatch({ contents: "always" });
  let tokensFile: string | undefined;
  let building = false;
  let watching = false;
  let served: string[] = [];
  let stopWatchingFolders: (() => void) | undefined;

  return {
    name: "dms-design",
    enforce: "pre",
    config(config, { command }) {
      building = command === "build";
      if (command !== "serve") return;
      served = servedFolders(projectRoot);
      const allowed = [...served, systemsDirectory(projectRoot)];
      return {
        optimizeDeps: { include: [CSS_IMAGE_DEPENDENCY] },
        ssr: { external: [DESIGN_PACKAGE] },
        server: { fs: { allow: servedAllowList(config, allowed) } },
      };
    },
    buildStart() {
      platform.pause();
      systems.pause();
      watching = this.meta.watchMode;
      const mode: Mode = {
        preview: !building || watching,
        inline: building && watching,
      };
      outputs.reset(mode);
    },
    configResolved(config) {
      tokensFile = normalizePath(join(config.cacheDir, TOKENS_STYLESHEET));
    },
    closeWatcher() {
      platform.close();
      systems.close();
    },
    closeBundle() {
      stopWatchingFolders?.();
    },
    configureServer(server) {
      stopWatchingFolders = watchFolders(server.watcher, projectRoot, [
        join(projectRoot, DESIGN_DIRECTORY),
        join(projectRoot, SYSTEMS_DIRECTORY),
      ]);
      server.middlewares.use(serveDesignFiles(served, projectRoot, server));
    },
    resolveId(id) {
      return id === SETTINGS_MODULE || OUTPUT_OF.has(`\0${id}`)
        ? `\0${id}`
        : undefined;
    },
    load(id) {
      if (id === `\0${SETTINGS_MODULE}`) return SETTINGS_CODE;
      const [path, query = ""] = id.split("?", 2);
      const output = OUTPUT_OF.get(id);
      const reads =
        output !== undefined ||
        (path === STYLESHEET && !NOT_A_STYLESHEET.test(query));
      if (reads && building && watching) {
        platform.add(this, platformFolder(projectRoot).directory);
        systems.add(this, join(projectRoot, SYSTEMS_DIRECTORY));
      }
      if (output !== undefined) return outputs.code(output);
      return reads
        ? stylesheetWithTokens(
            writeTokens(tokensFile, outputs.code("stylesheet")),
          )
        : undefined;
    },
    watchChange(id) {
      if (
        building &&
        watching &&
        (designFile(designPath, id) !== undefined ||
          designFile(systemsPath, id) !== undefined)
      ) {
        outputs.forget();
      }
    },
    hotUpdate({ file, timestamp, modules }) {
      const changedFile = platformFile(projectRoot, outputs.from(), file);
      if (changedFile === undefined) {
        reportSystemChange(this.environment, projectRoot, file);
        return undefined;
      }
      const graph = this.environment.moduleGraph;
      const stale = staleModules(graph, outputs.refresh(timestamp));
      for (const module of stale) graph.invalidateModule(module);
      if (this.environment.name === "client") {
        this.environment.hot.send({
          type: "custom",
          event: DESIGN_CHANGED,
          data: { file: changedFile },
        });
      }
      reportSystemChange(this.environment, projectRoot, file);
      return [...modules, ...stale];
    },
  };
}
