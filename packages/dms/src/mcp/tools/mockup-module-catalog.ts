import { z } from "zod";
import { manifestOf } from "../../mockup";
import { loadStoreCatalog, type StoreCatalogEntry } from "../../store";
import { defineTool, jsonResult } from "../tool";

/** What a mockup that installs the module shows of it. */
type ManifestSummary = {
  tenancy: boolean;
  /** Ids of the sidebar widgets, `<module>:<widget>`. */
  widgets: string[];
  /** Full ids of the settings pages it adds under `/settings`. */
  settings: string[];
};

/** One catalog module as `mockup_module_catalog` answers it. */
type CatalogModule = {
  id: string;
  package: string;
  category: string;
  title?: string;
  purpose?: string;
  /** None when this dms version has no visual manifest for the module. */
  manifest: ManifestSummary | null;
};

function describeModule(entry: StoreCatalogEntry): CatalogModule {
  const base = {
    id: entry.id,
    package: entry.package,
    category: entry.category,
  };
  const manifest = manifestOf(entry.id);
  if (manifest === undefined) return { ...base, manifest: null };
  return {
    ...base,
    title: manifest.title,
    purpose: manifest.description,
    manifest: {
      tenancy: manifest.tenancy === true,
      widgets: manifest.widgets.map((widget) => widget.id),
      settings: manifest.settings.map((page) => page.id),
    },
  };
}

/** `mockup_module_catalog`: the modules of the module store, with what each brings to a mockup. */
export const mockupModuleCatalogTool = defineTool({
  name: "mockup_module_catalog",
  title: "List the DMS modules",
  description:
    "Lists every official DMS module of the module store: the remote catalog of `store.catalogUrl` when it is configured and readable, the catalog @antelopejs/dms ships otherwise. Answers `{ modules }`, each `{ id, package, category, title?, purpose?, manifest }`. `id` is what a mockup's `modules` lists, `package` what `ajs project modules add` installs. `manifest` is what the module shows in a mockup: `tenancy` (it makes the app multi-tenant), the ids of its sidebar `widgets` and of the `settings` pages it adds. A module with `manifest: null` has no manifest in this dms version: a mockup cannot list it yet. Call it before proposing a module in a mockup interview, rather than relying on a list you remember. Changes nothing.",
  effect: "read",
  input: z.object({}),
  run: async () =>
    jsonResult({ modules: (await loadStoreCatalog()).map(describeModule) }),
});
