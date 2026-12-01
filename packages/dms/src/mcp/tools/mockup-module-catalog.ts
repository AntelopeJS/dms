import { z } from "zod";
import {
  type MockupInstalledModule,
  describeWithinBudget,
  type ModuleLoader,
  loadModuleContext,
  moduleStates,
} from "../../mockup";
import { loadStoreCatalog, type StoreCatalogEntry } from "../../store";
import { JsonValueSchema } from "../json";
import { defineTool, jsonResult } from "../tool";

/** What an installed module registers in the DMS runtime, as `mockup_module_catalog` answers it. */
type Provides = Pick<
  MockupInstalledModule,
  "tenancy" | "root" | "pages" | "extensions" | "settings"
>;

/** One catalog module as `mockup_module_catalog` answers it. */
type CatalogModule = {
  id: string;
  package: string;
  category: string;
  /** The package's npm `description`; none when npm cannot say. */
  description?: string;
  /** Whether the project runs the module now. */
  installed: boolean;
  /** What the module registers, read from the DMS registries; only when it is installed. */
  provides?: Provides;
};

function describeModule(
  entry: StoreCatalogEntry & { description?: string },
  provided: ReadonlyMap<string, MockupInstalledModule>,
): CatalogModule {
  const base = {
    id: entry.id,
    package: entry.package,
    category: entry.category,
    ...(entry.description !== undefined && { description: entry.description }),
  };
  const installed = provided.get(entry.id);
  if (installed === undefined) return { ...base, installed: false };
  return {
    ...base,
    installed: true,
    provides: {
      ...(installed.tenancy && { tenancy: installed.tenancy }),
      ...(installed.root && { root: installed.root }),
      pages: installed.pages,
      extensions: installed.extensions,
      settings: installed.settings,
    },
  };
}

/**
 * `mockup_module_catalog` over `load`, which reads the catalog, the npm
 * descriptions and what the project holds: a test passes a loader that asks
 * npm nothing.
 */
export function createModuleCatalogTool(load: ModuleLoader) {
  return defineTool({
    name: "mockup_module_catalog",
    title: "List the DMS modules",
    description:
      "Lists every official DMS module of the module store: the remote catalog of `store.catalogUrl` when it is configured and readable, the catalog @antelopejs/dms ships otherwise. Answers `{ modules }`, each `{ id, package, category, description?, installed, provides? }`. `id` is what a mockup's `modules` lists, `package` what `ajs project modules add` installs, `description` the package's npm description (absent when npm cannot say). `installed` says whether the project runs the module. An installed module's `provides` is read from the DMS runtime registries the real menu is built from: its `root` (`RegisterModule`), its `pages`, its page `extensions`, the `settings` categories and pages it adds under /settings, and `tenancy` when it owns a tenant access gate. A module that is not installed provides nothing yet: list it in a mockup and call `mockup_install_modules` once the user approves. Call it before proposing a module in a mockup interview, rather than relying on a list you remember. Changes nothing.",
    effect: "read",
    input: z.object({}),
    run: async () => {
      const ids = (await loadStoreCatalog()).map((entry) => entry.id);
      const context = await load(ids);
      const provided = new Map(
        moduleStates(ids, context).flatMap((module) =>
          module.kind === "catalog" && module.installed
            ? [[module.id, module] as const]
            : [],
        ),
      );
      return jsonResult(
        JsonValueSchema.parse({
          modules: context.catalog.map((entry) =>
            describeModule(entry, provided),
          ),
        }),
      );
    },
  });
}

/** `mockup_module_catalog`: the modules of the module store, with what each installed one registers. */
export const mockupModuleCatalogTool = createModuleCatalogTool((modules) =>
  loadModuleContext(modules, { describe: describeWithinBudget }),
);
