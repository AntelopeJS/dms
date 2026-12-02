import { GetRuntimeInfo } from "@antelopejs/interface-core/runtime";
import {
  type RegisteredPage,
  type RegisteredSettings,
  type RegistrySnapshot,
  readRegisteredPage,
  readRegisteredSettings,
  readRegistrySnapshot,
} from "../implementations/dms/services";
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
  registry: RegistrySnapshot;
  /** The pages the project registers that the spec extends, as the real dashboard serves them, by full id. A page no module registers is absent. */
  live: ReadonlyMap<string, RegisteredPage>;
  /** The real dashboard's settings; absent while the settings root is not registered. */
  settings?: RegisteredSettings;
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
  registry: EMPTY_REGISTRY,
  live: new Map(),
};

/** What a loader does besides reading what the project holds. */
export interface ModuleLoadOptions {
  /** The full ids of the pages the spec extends, read from the registries as `live`. */
  targets?: readonly string[];
  /** Reads the real dashboard's settings as `settings`, which a mockup's state carries. */
  withSettings?: boolean;
  /** Reads the npm description of the catalog modules the spec lists; without it none is read. */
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

/** The pages of `targets` the registries hold, by full id. */
async function readLivePages(
  targets: readonly string[],
): Promise<ReadonlyMap<string, RegisteredPage>> {
  const pages = await Promise.all(
    [...new Set(targets)].map(readRegisteredPage),
  );
  return new Map(pages.flatMap((page) => (page ? [[page.id, page]] : [])));
}

/**
 * Loads what `modules` are read against. The catalog comes from the store's
 * one loader, the remote `store.catalogUrl` one when it answers. A spec with
 * no module reads no catalog, and one with custom modules only reads the
 * catalog alone. The pages of `targets` are read in every case, and the
 * real settings when `withSettings` is set.
 */
export async function loadModuleContext(
  modules: readonly MockupSpecModule[],
  { describe, targets = [], withSettings = false }: ModuleLoadOptions = {},
): Promise<ModuleContext> {
  const [live, settings] = await Promise.all([
    readLivePages(targets),
    withSettings ? readRegisteredSettings() : undefined,
  ]);
  const read = { live, ...(settings && { settings }) };
  if (modules.length === 0) return { ...NO_MODULES, ...read };
  const catalog = await loadStoreCatalog();
  const listed = new Set(modules.filter(isCatalogModule));
  if (listed.size === 0) return { ...NO_MODULES, catalog, ...read };
  const { projectPath } = await GetRuntimeInfo();
  const [described, runtime, declarations] = await Promise.all([
    describe
      ? describe(
          catalog.filter((entry) => listed.has(entry.id)),
          projectPath,
        )
      : [],
    listRuntimeModules(),
    listCatalogDeclarations(catalog).catch(
      () => new Map<string, StoreDeclaration>(),
    ),
  ]);
  const byId = new Map(described.map((entry) => [entry.id, entry]));
  return {
    catalog: catalog.map((entry) => byId.get(entry.id) ?? entry),
    runtime: [...runtime.values()],
    declarations,
    registry: readRegistrySnapshot(),
    ...read,
  };
}
