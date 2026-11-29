import { bundledCatalog } from "../store/catalog";
import type { MockupModule, MockupSpecModule, MockupSpecPage } from "./model";
import { manifestOf, manifestPages } from "./module-manifests";

/** The icon of a custom module that names none. */
export const DEFAULT_MODULE_ICON = "i-ph-squares-four";

/** Whether a spec's `modules` entry names a catalog module, as a custom module is an object. */
export function isCatalogModule(entry: MockupSpecModule): entry is string {
  return typeof entry === "string";
}

/** The ids of the bundled store catalog, the modules a spec may list. */
export function knownModuleIds(): string[] {
  return bundledCatalog().map((entry) => entry.id);
}

/** A problem of a spec's `modules` or of a page a module lists, at its path into the spec. */
export interface ModuleIssue {
  path: Array<string | number>;
  message: string;
}

/**
 * The problems of a spec's `modules`, each at its path: an id the bundled
 * catalog does not list, a module listed twice, a custom module that takes a
 * catalog id, a custom module page that no spec page has, a page that two
 * modules list (a custom listing, or an override of a listed catalog
 * module's manifest page), and a listed page that sets its own `category`.
 */
export function moduleIssues(
  modules: readonly MockupSpecModule[],
  pages: readonly Pick<MockupSpecPage, "id" | "category">[],
): ModuleIssue[] {
  const known = knownModuleIds();
  const specIds = new Set(pages.map((page) => page.id));
  const issues: ModuleIssue[] = [];
  const listedBy = new Map<string, string>();
  const catalogListed = new Set<string>();
  for (const entry of modules) {
    if (!isCatalogModule(entry) || catalogListed.has(entry)) continue;
    if (!known.includes(entry)) continue;
    catalogListed.add(entry);
    const manifest = manifestOf(entry);
    for (const page of manifest ? manifestPages(manifest) : []) {
      if (specIds.has(page.id)) listedBy.set(page.id, entry);
    }
  }
  const seen = new Set<string>();
  modules.forEach((entry, index) => {
    if (isCatalogModule(entry)) {
      if (!known.includes(entry)) {
        issues.push({
          path: ["modules", index],
          message: `no module has the id "${entry}": the modules are ${known.join(", ")}`,
        });
        return;
      }
      if (seen.has(entry)) {
        issues.push({
          path: ["modules", index],
          message: `the module "${entry}" is already listed`,
        });
      }
      seen.add(entry);
      return;
    }
    if (known.includes(entry.id)) {
      issues.push({
        path: ["modules", index, "id"],
        message: `"${entry.id}" is the catalog module's id: give the custom module another one`,
      });
    } else if (seen.has(entry.id)) {
      issues.push({
        path: ["modules", index, "id"],
        message: `the module "${entry.id}" is already listed`,
      });
    }
    seen.add(entry.id);
    entry.pages.forEach((id, at) => {
      const path = ["modules", index, "pages", at];
      if (!specIds.has(id)) {
        issues.push({ path, message: `no page has the id "${id}"` });
        return;
      }
      const owner = listedBy.get(id);
      if (owner !== undefined) {
        issues.push({
          path,
          message: `the page "${id}" is already listed by the module "${owner}"`,
        });
        return;
      }
      listedBy.set(id, entry.id);
    });
  });
  pages.forEach((page, index) => {
    if (page.category !== undefined && listedBy.has(page.id)) {
      issues.push({
        path: ["pages", index, "category"],
        message:
          "a module's page is listed under the module: leave category out",
      });
    }
  });
  return issues;
}

/** A page of the app as the compiler places it: a spec page, or a catalog module's manifest page. */
export interface PagePlacement {
  page: MockupSpecPage;
  /** Where the page is in the spec: `/pages/<index>`, or `/modules/<index>` of the catalog module that brings it. */
  pointer: string;
  /** The page comes from a manifest: no spec page holds it. */
  manifest: boolean;
  /** Set when a module lists the page: the module category it sits under, none at the module's root. */
  placed?: { category: string | undefined };
}

/** What a spec's `modules` make of the app: the modules as drawn and every page the app holds. */
export interface ModulePlan {
  modules: MockupModule[];
  /** The spec's pages, then the pages of each listed catalog module that no spec page overrides, in module order. */
  pages: PagePlacement[];
}

/**
 * The modules of a spec as the viewer draws them, in the spec's order, and
 * the pages they bring. A catalog module takes its title and sub-sections
 * from its manifest; a spec page with a manifest page's id takes that page's
 * place. An id the catalog lacks and a catalog id listed again are left out:
 * a spec holding either is refused, and only a raw spec's strings reach here
 * that way.
 */
export function planModules(
  modules: readonly MockupSpecModule[],
  pages: readonly MockupSpecPage[],
): ModulePlan {
  const catalog = bundledCatalog();
  const specIds = new Set(pages.map((page) => page.id));
  const built: MockupModule[] = [];
  const brought: PagePlacement[] = [];
  const placed = new Map<string, { category: string | undefined }>();
  const seen = new Set<string>();
  modules.forEach((entry, moduleIndex) => {
    if (!isCatalogModule(entry)) {
      for (const id of entry.pages) placed.set(id, { category: undefined });
      built.push({
        id: entry.id,
        title: entry.title,
        icon: entry.icon ?? DEFAULT_MODULE_ICON,
        categories: [],
        pages: entry.pages,
      });
      return;
    }
    const found = catalog.find((candidate) => candidate.id === entry);
    const manifest = manifestOf(entry);
    if (!found || !manifest || seen.has(entry)) return;
    seen.add(entry);
    for (const page of manifestPages(manifest)) {
      placed.set(page.id, { category: page.category });
      if (specIds.has(page.id)) continue;
      brought.push({
        page,
        pointer: `/modules/${moduleIndex}`,
        manifest: true,
      });
    }
    built.push({
      id: found.id,
      title: manifest.title,
      icon: found.icon,
      package: found.package,
      categories: manifest.categories,
      pages: manifest.pages.map((page) => page.id),
      ...(manifest.tenant && {
        tenant: {
          title: manifest.tenant.title,
          categories: manifest.tenant.categories,
          pages: manifest.tenant.pages.map((page) => page.id),
        },
      }),
    });
  });
  const own = pages.map((page, index): PagePlacement => ({
    page,
    pointer: `/pages/${index}`,
    manifest: false,
    ...(placed.has(page.id) && { placed: placed.get(page.id) }),
  }));
  return {
    modules: built,
    pages: [
      ...own,
      ...brought.map((entry) => ({
        ...entry,
        placed: placed.get(entry.page.id),
      })),
    ],
  };
}
