import { GetRuntimeInfo } from "@antelopejs/interface-core/runtime";
import {
  type ExtensionFilter,
  type RegistrySnapshot,
  readOrLog,
  readRegisteredPage,
  readRegisteredSettings,
  readRegistrySnapshot,
} from "../implementations/dms/services";
import type { RegisteredPage, RegisteredSettings } from "../types";
import {
  describeCatalog,
  type DescribedCatalogEntry,
  listCatalogDeclarations,
  listRuntimeModules,
  loadStoreCatalog,
  type RuntimeModule,
  type StoreCatalogEntry,
  signalModulesChanged,
  type StoreDeclaration,
} from "../store";
import type { MockupSpecModule } from "./model";
import type { MockupModuleComponent } from "./module-component";
import { readModuleComponents } from "./module-components";
import {
  DMS_PACKAGE,
  type ProjectKind,
  readProjectKind,
  runningModuleIds,
} from "./module-install";
import { moduleStates } from "./module-states";
import { isCatalogModule } from "./modules";

/**
 * What a spec's `modules` are read against: the catalog the store offers, the
 * modules the project declares and runs, and what the DMS registries hold.
 * Plain data, loaded once where a spec is read or written and passed down.
 */
export interface ModuleContext {
  /** The catalog the one loader answers, with the npm description of each module the caller asked to describe. */
  catalog: readonly DescribedCatalogEntry[];
  /** The modules the runtime holds, working copies among them. */
  runtime: readonly RuntimeModule[];
  /** The entries of antelope.config.ts that install a catalog module from npm, by catalog id. */
  declarations: ReadonlyMap<string, StoreDeclaration>;
  /** How the project adds a module, which the command of a missing one follows. */
  projectKind: ProjectKind;
  registry: RegistrySnapshot;
  /**
   * The pages the project registers that the spec extends, by full id: each
   * one's own blocks with the extensions of the DMS and of the catalog modules
   * the project runs assembled in, and none of the extensions the project's
   * own modules register, which the spec describes. A page no module
   * registers is absent.
   */
  live: ReadonlyMap<string, RegisteredPage>;
  /** The real dashboard's settings; absent while the settings root is not registered. */
  settings?: RegisteredSettings;
  /**
   * The pages the installed modules own, by full id, each with every
   * extension assembled in, and none of the pages `live` already holds. Absent
   * unless the loader was asked for them ({@link ModuleLoadOptions.withModulePages}).
   */
  modulePages?: ReadonlyMap<string, RegisteredPage>;
  /**
   * The custom components the project's modules register, each once. Absent
   * unless the loader was asked for the module pages
   * ({@link ModuleLoadOptions.withModulePages}).
   */
  moduleComponents?: readonly MockupModuleComponent[];
}

/**
 * Reads the {@link ModuleContext} a spec's `modules` need, with the pages
 * `targets` names, the full ids its pages extend, as `live`.
 */
export type ModuleLoader = (
  modules: readonly MockupSpecModule[],
  targets?: readonly string[],
) => Promise<ModuleContext>;

const EMPTY_REGISTRY: RegistrySnapshot = {
  modules: [],
  categories: [],
  pages: [],
  extensions: [],
  tenantGates: [],
};

/** The context of a spec that lists no module: nothing is read against it. */
export const NO_MODULES: ModuleContext = {
  catalog: [],
  runtime: [],
  declarations: new Map(),
  projectKind: "standalone",
  registry: EMPTY_REGISTRY,
  live: new Map(),
};

/** What a loader does besides reading what the project holds. */
export interface ModuleLoadOptions {
  /** The full ids of the pages the spec extends, read from the registries as `live`. */
  targets?: readonly string[];
  /** Reads the real dashboard's settings as `settings`, which a mockup's state carries. */
  withSettings?: boolean;
  /** Reads the pages the installed modules own as `modulePages`, and the custom components of the project's modules as `moduleComponents`, which a mockup's state carries. */
  withModulePages?: boolean;
  /** Reads the npm description of the catalog modules the spec lists or the project runs; without it none is read. */
  describe?: (
    entries: readonly StoreCatalogEntry[],
    projectPath: string,
  ) => Promise<DescribedCatalogEntry[]>;
}

/** How long a read waits for npm to describe the modules: a registry that is slow or down does not hold a mockup back. */
export const DESCRIPTION_BUDGET_MS = 3000;

/**
 * {@link describeCatalog} that waits `budgetMs` for npm at most. A module npm
 * has not described by then is left without a description, and the lookup,
 * which the cache keeps going, tells the mockups to read the modules again
 * once it ends, so a late answer still reaches them.
 */
export async function describeWithinBudget(
  entries: readonly StoreCatalogEntry[],
  projectPath: string,
  budgetMs: number = DESCRIPTION_BUDGET_MS,
  describe: typeof describeCatalog = describeCatalog,
): Promise<DescribedCatalogEntry[]> {
  const lookup = describe(entries, projectPath);
  let timer: NodeJS.Timeout | undefined;
  const budget = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), budgetMs);
  });
  const answered = await Promise.race([lookup, budget]);
  clearTimeout(timer);
  if (answered) return answered;
  lookup.then(signalModulesChanged, () => undefined);
  return [...entries];
}

/**
 * The extensions of a page a spec extends that its reading keeps: those of the
 * DMS itself and of the modules that run a catalog package. Every other
 * module is the project's own, and the spec is what describes its extensions.
 * One registered outside any module is the project's too.
 */
export function shippedExtensions(
  catalog: readonly StoreCatalogEntry[],
  runtime: readonly RuntimeModule[],
): ExtensionFilter {
  const shipped = new Set(
    [DMS_PACKAGE, ...catalog.map((entry) => entry.package)].flatMap((name) => [
      ...runningModuleIds(name, runtime),
    ]),
  );
  return (owner) => owner !== undefined && shipped.has(owner);
}

/** The pages of `targets` the registries hold, by full id, each read with the extensions `keepExtension` keeps. */
async function readLivePages(
  targets: readonly string[],
  keepExtension: ExtensionFilter,
): Promise<ReadonlyMap<string, RegisteredPage>> {
  const pages = await Promise.all(
    [...new Set(targets)].map((target) =>
      readOrLog((id) => readRegisteredPage(id, keepExtension), target),
    ),
  );
  return new Map(pages.flatMap((page) => (page ? [[page.id, page]] : [])));
}

/** The catalog ids `catalog` lists that `runtime` runs, in the catalog's order. */
export function runningCatalogIds(
  catalog: readonly StoreCatalogEntry[],
  runtime: readonly RuntimeModule[],
): string[] {
  return catalog
    .filter((entry) => runningModuleIds(entry.package, runtime).size > 0)
    .map((entry) => entry.id);
}

const keepEveryExtension: ExtensionFilter = () => true;

/** The pages the installed modules of `context` own and `context.live` lacks, read with every extension. */
export async function readModulePages(
  modules: readonly MockupSpecModule[],
  context: ModuleContext,
): Promise<ReadonlyMap<string, RegisteredPage>> {
  const ids = moduleStates(modules, context).flatMap((state) =>
    state.kind === "catalog" && state.installed
      ? state.pages.map((page) => page.id)
      : [],
  );
  return readLivePages(
    ids.filter((id) => !context.live.has(id)),
    keepEveryExtension,
  );
}

/**
 * Loads what `modules` are read against. The catalog comes from the store's
 * one loader, the remote `store.catalogUrl` one when it answers, and the
 * runtime and the registries are read with it: the modules the project runs
 * belong to every mockup, whether the spec lists them or not. The
 * declarations and the project kind, which only the commands and warnings of
 * a listed module need, are read when the spec lists a catalog module. The
 * pages of `targets` are read against the catalog and the runtime, to leave
 * the project's own extensions out of them. The real settings are read when
 * `withSettings` is set, and the pages the installed modules own and the
 * custom components of the project's modules when `withModulePages` is.
 */
export async function loadModuleContext(
  modules: readonly MockupSpecModule[],
  {
    describe,
    targets = [],
    withSettings = false,
    withModulePages = false,
  }: ModuleLoadOptions = {},
): Promise<ModuleContext> {
  const listed = new Set(modules.filter(isCatalogModule));
  const [catalog, runtimeModules] = await Promise.all([
    loadStoreCatalog(),
    listRuntimeModules(),
  ]);
  const runtime = [...runtimeModules.values()];
  const [live, settings] = await Promise.all([
    readLivePages(targets, shippedExtensions(catalog, runtime)),
    withSettings ? readRegisteredSettings() : undefined,
  ]);
  const shown = new Set([...listed, ...runningCatalogIds(catalog, runtime)]);
  const projectPath =
    describe || listed.size > 0 ? (await GetRuntimeInfo()).projectPath : "";
  const [described, declarations, projectKind] = await Promise.all([
    describe
      ? describe(
          catalog.filter((entry) => shown.has(entry.id)),
          projectPath,
        )
      : [],
    listed.size > 0
      ? listCatalogDeclarations(catalog).catch(
          () => new Map<string, StoreDeclaration>(),
        )
      : NO_MODULES.declarations,
    listed.size > 0 ? readProjectKind(projectPath) : NO_MODULES.projectKind,
  ]);
  const byId = new Map(described.map((entry) => [entry.id, entry]));
  const context: ModuleContext = {
    catalog: catalog.map((entry) => byId.get(entry.id) ?? entry),
    runtime,
    declarations,
    projectKind,
    registry: readRegistrySnapshot(),
    live,
    ...(settings && { settings }),
  };
  if (!withModulePages) return context;
  return {
    ...context,
    modulePages: await readModulePages(modules, context),
    moduleComponents: readModuleComponents(context.registry, runtime),
  };
}
