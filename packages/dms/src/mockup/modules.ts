import { MODULE_PAGE_PREFIX } from "./extensions";
import type {
  MockupIssue,
  MockupSpecModule,
  MockupSpecPagePlacement,
} from "./model";
import { settingsFullId } from "./settings-sections";
import { userText } from "./warning-text";

/** Whether a spec's `modules` entry names a catalog module, as a custom module is an object. */
export function isCatalogModule(entry: MockupSpecModule): entry is string {
  return typeof entry === "string";
}

/** A problem of a spec's `modules` or of a page that names one, at its path into the spec. */
export interface ModuleIssue extends Pick<
  MockupIssue,
  "message" | "title" | "hint"
> {
  path: Array<string | number>;
}

function entryIssues(modules: readonly MockupSpecModule[]): ModuleIssue[] {
  const seen = new Set<string>();
  const issues: ModuleIssue[] = [];
  modules.forEach((entry, index) => {
    const id = isCatalogModule(entry) ? entry : entry.id;
    if (seen.has(id)) {
      issues.push({
        path: isCatalogModule(entry)
          ? ["modules", index]
          : ["modules", index, "id"],
        message: `the module "${id}" is already listed`,
        ...userText(
          `Module "${id}" is listed twice`,
          "Remove one of the entries",
        ),
      });
    }
    seen.add(id);
  });
  return issues;
}

/**
 * The problems of a spec's `modules` against `catalog`, the entries the
 * store's one loader answers: an id the catalog does not list, and a custom
 * module that takes a catalog id.
 */
export function catalogModuleIssues(
  modules: readonly MockupSpecModule[],
  catalog: ReadonlyArray<{ id: string }>,
): ModuleIssue[] {
  const known = catalog.map((entry) => entry.id);
  return modules.flatMap((entry, index): ModuleIssue[] => {
    if (isCatalogModule(entry)) {
      return known.includes(entry)
        ? []
        : [
            {
              path: ["modules", index],
              message: `no module has the id "${entry}": the modules are ${known.join(", ")}`,
              ...userText(
                `No module has the id "${entry}"`,
                "Use the id of a catalog module",
              ),
            },
          ];
    }
    return known.includes(entry.id)
      ? [
          {
            path: ["modules", index, "id"],
            message: `"${entry.id}" is the catalog module's id: give the custom module another one`,
            ...userText(
              `"${entry.id}" is a catalog module's id`,
              "Give the custom module another id",
            ),
          },
        ]
      : [];
  });
}

/** The fields of a page that place an extension, and mean nothing on a page that extends none. */
const EXTENSION_ONLY_FIELDS = [
  "before",
  "after",
  "order",
  "sourceVersion",
] as const;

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
  if (page.settings !== undefined) {
    for (const field of SETTINGS_EXCLUDED_FIELDS) {
      if (page[field] !== undefined) {
        issues.push({
          path: at("settings"),
          message: `a settings page is listed under /settings and takes no ${field}: leave ${field} out, or leave settings out`,
          ...userText(
            `A settings page takes no ${field}`,
            `Leave ${field} out, or settings`,
          ),
        });
      }
    }
  }
  if (page.module !== undefined) {
    if (!listed.has(page.module)) {
      issues.push({
        path: at("module"),
        message: `no module of the spec has the id "${page.module}": list it in modules first`,
        ...userText(
          `No module has the id "${page.module}"`,
          "List it in modules first",
        ),
      });
    }
    if (page.extends !== undefined) {
      issues.push({
        path: at("extends"),
        message:
          "a page is added to a module or extends an existing page, not both: leave module or extends out",
        ...userText(
          "A page has a module and extends",
          "Leave module, or extends, out",
        ),
      });
    }
    if (page.category !== undefined) {
      issues.push({
        path: at("category"),
        message: "a module page sits at its module's root: leave category out",
        ...userText("A module page has a category", "Leave category out"),
      });
    }
  }
  if (page.extends === undefined) {
    for (const field of EXTENSION_ONLY_FIELDS) {
      if (page[field] !== undefined) {
        issues.push({
          path: at(field),
          message: `${field} belongs to an extension of an existing page: set extends, or leave ${field} out`,
          ...userText(
            `${field} needs extends`,
            `Set extends, or leave ${field} out`,
          ),
        });
      }
    }
    return issues;
  }
  if (page.before !== undefined && page.after !== undefined) {
    issues.push({
      path: at("after"),
      message: "an extension goes before or after an anchor, not both",
      ...userText(
        "An extension has two anchors",
        "Keep before, or after, not both",
      ),
    });
  }
  if (pageIds.has(page.extends)) {
    issues.push({
      path: at("extends"),
      message: `"${page.extends}" is a page of this spec: a mockup changes its own pages directly, so edit it instead of extending it`,
      ...userText(
        "It extends a page of this spec",
        "Edit that page instead of extending it",
      ),
    });
  }
  return issues;
}

/** The full id the build gives a page of the spec that names where it lives; none for an extension, which is no page of its own. */
function fullIdsOf(page: MockupSpecPagePlacement): string[] {
  const { id, category, module, settings } = page;
  if (page.extends !== undefined) return [];
  if (settings !== undefined) return [settingsFullId(settings, id)];
  if (module !== undefined) return [`${MODULE_PAGE_PREFIX}${module}.${id}`];
  return category === undefined ? [] : [`${category}.${id}`];
}

/**
 * The problems of a spec's `modules` and of the pages that name them that need
 * no catalog, each at its path: a module listed twice, a page whose `module`
 * no listed module has, a page that sets `module` with `extends` or with `category`, a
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
    pages.flatMap((page) => [page.id, ...fullIdsOf(page)]),
  );
  return [
    ...entryIssues(modules),
    ...pages.flatMap((page, index) => pageIssues(page, index, listed, pageIds)),
  ];
}
