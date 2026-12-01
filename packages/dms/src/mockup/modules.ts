import { bundledCatalog } from "../store/catalog";
import type { MockupSpecModule, MockupSpecPagePlacement } from "./model";

/** Whether a spec's `modules` entry names a catalog module, as a custom module is an object. */
export function isCatalogModule(entry: MockupSpecModule): entry is string {
  return typeof entry === "string";
}

/** The ids of the bundled store catalog, the modules a spec may list. */
export function knownModuleIds(): string[] {
  return bundledCatalog().map((entry) => entry.id);
}

/** A problem of a spec's `modules` or of a page that names one, at its path into the spec. */
export interface ModuleIssue {
  path: Array<string | number>;
  message: string;
}

function entryIssues(modules: readonly MockupSpecModule[]): ModuleIssue[] {
  const known = knownModuleIds();
  const seen = new Set<string>();
  const issues: ModuleIssue[] = [];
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
  });
  return issues;
}

/** The fields of a page that place an extension, and mean nothing on a page that extends none. */
const EXTENSION_ONLY_FIELDS = ["before", "after", "order"] as const;

/** The fields of a page that place it elsewhere than under the settings. */
const SETTINGS_EXCLUDED_FIELDS = ["category", "module", "extends"] as const;

function pageIssues(
  page: MockupSpecPagePlacement,
  index: number,
  listed: ReadonlySet<string>,
  pageIds: ReadonlySet<string>,
): ModuleIssue[] {
  const at = (field: string): Array<string | number> => ["pages", index, field];
  const issues: ModuleIssue[] = [];
  if (page.settings === true) {
    for (const field of SETTINGS_EXCLUDED_FIELDS) {
      if (page[field] !== undefined) {
        issues.push({
          path: at("settings"),
          message: `a settings page is listed under /settings and takes no ${field}: leave ${field} out, or leave settings out`,
        });
      }
    }
  }
  if (page.module !== undefined) {
    if (!listed.has(page.module)) {
      issues.push({
        path: at("module"),
        message: `no module of the spec has the id "${page.module}": list it in modules first`,
      });
    }
    if (page.extends !== undefined) {
      issues.push({
        path: at("extends"),
        message:
          "a page is added to a module or extends an existing page, not both: leave module or extends out",
      });
    }
    if (page.category !== undefined) {
      issues.push({
        path: at("category"),
        message: "a module page sits at its module's root: leave category out",
      });
    }
  }
  if (page.extends === undefined) {
    for (const field of EXTENSION_ONLY_FIELDS) {
      if (page[field] !== undefined) {
        issues.push({
          path: at(field),
          message: `${field} places an extension of an existing page: set extends, or leave ${field} out`,
        });
      }
    }
    return issues;
  }
  if (page.before !== undefined && page.after !== undefined) {
    issues.push({
      path: at("after"),
      message: "an extension goes before or after an anchor, not both",
    });
  }
  if (pageIds.has(page.extends)) {
    issues.push({
      path: at("extends"),
      message: `"${page.extends}" is a page of this spec: a mockup changes its own pages directly, so edit it instead of extending it`,
    });
  }
  return issues;
}

/**
 * The problems of a spec's `modules` and of the pages that name them, each at
 * its path: an id the bundled catalog does not list, a module listed twice, a
 * custom module that takes a catalog id, a page whose `module` no listed
 * module has, a page that sets `module` with `extends` or with `category`, a
 * `before`, `after` or `order` without `extends`, an extension with both
 * `before` and `after`, an `extends` that names a page of the spec, and a
 * settings page that also sets a `category`, a `module` or an `extends`.
 */
export function moduleIssues(
  modules: readonly MockupSpecModule[],
  pages: readonly MockupSpecPagePlacement[],
): ModuleIssue[] {
  const listed = new Set(
    modules.map((entry) => (isCatalogModule(entry) ? entry : entry.id)),
  );
  const pageIds = new Set(
    pages.flatMap((page) =>
      page.settings === true ? [page.id, `settings.${page.id}`] : [page.id],
    ),
  );
  return [
    ...entryIssues(modules),
    ...pages.flatMap((page, index) => pageIssues(page, index, listed, pageIds)),
  ];
}
