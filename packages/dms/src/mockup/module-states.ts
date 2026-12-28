import { z } from "zod";
import type { RegisteredEntry } from "../implementations/dms/services";
import { CATALOG_I18N_PREFIX, type StoreCatalogEntry } from "../store";
import { jsonPointer } from "./json";
import type { ModuleContext } from "./module-context";
import {
  installStep,
  type ListedCatalogModule,
  moduleNotRunning,
  type ModuleNotRunning,
  runningModuleIds,
  uninstalledModuleReason,
} from "./module-install";
import { userText } from "./warning-text";
import type { MockupIssue, MockupSpecModule, MockupWarning } from "./model";
import { catalogModuleIssues, isCatalogModule } from "./modules";
import type {
  MockupInstalledModule,
  MockupModule,
  MockupModuleSetting,
} from "./state";

/** The icon of a custom module that names none. */
export const DEFAULT_MODULE_ICON = "i-ph-squares-four";

/** The full id of the settings root, whose descendants are the settings. */
const SETTINGS_ROOT = "settings";

function isUnderSettings(fullId: string): boolean {
  return fullId === SETTINGS_ROOT || fullId.startsWith(`${SETTINGS_ROOT}.`);
}

/** Code-unit order, as the menu compares names. */
export function compareText(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

/** The menu's order: `order`, then title, then id. */
function byMenuOrder(left: RegisteredEntry, right: RegisteredEntry): number {
  return (
    (left.order ?? 0) - (right.order ?? 0) ||
    compareText(left.title, right.title) ||
    compareText(left.fullId, right.fullId)
  );
}

function settingOf(
  entry: RegisteredEntry,
  kind: MockupModuleSetting["kind"],
): MockupModuleSetting {
  return {
    id: entry.fullId,
    title: entry.title,
    kind,
    ...(entry.icon !== undefined && { icon: entry.icon }),
    ...(entry.category !== undefined && { category: entry.category }),
  };
}

/**
 * What the registries hold of the module `entry`, run by the runtime modules
 * `owners`: the root it registers under the catalog id, the pages and
 * settings entries those modules registered or a page declared as its own,
 * none of them hidden from the menu, the page extensions, and whether it owns a tenant access gate. A settings
 * page carries no `module`, so its owner is the AntelopeJS module that
 * registered it.
 */
function installedModule(
  entry: StoreCatalogEntry & { description?: string },
  owners: ReadonlySet<string>,
  { registry }: ModuleContext,
): MockupInstalledModule {
  const owns = (candidate: { owner?: string; module?: string }): boolean =>
    (candidate.owner !== undefined && owners.has(candidate.owner)) ||
    candidate.module === entry.id;
  const root = registry.modules.find((module) => module.id === entry.id);
  const description = root?.description ?? entry.description;
  const pages = registry.pages
    .filter(
      (page) => owns(page) && !page.hidden && !isUnderSettings(page.fullId),
    )
    .sort(byMenuOrder);
  const categories = registry.categories
    .filter(
      (category) =>
        owns(category) &&
        !category.hidden &&
        !isUnderSettings(category.fullId) &&
        category.fullId !== `modules.${entry.id}`,
    )
    .sort(byMenuOrder);
  const settingCategories = registry.categories
    .filter(
      (category) =>
        owns(category) && !category.hidden && isUnderSettings(category.fullId),
    )
    .map((category) => settingOf(category, "category"));
  const settingPages = registry.pages
    .filter(
      (page) => owns(page) && !page.hidden && isUnderSettings(page.fullId),
    )
    .map((page) => settingOf(page, "page"));
  return {
    kind: "catalog",
    installed: true,
    id: entry.id,
    package: entry.package,
    icon: root?.icon ?? entry.icon,
    title: root?.title ?? `${CATALOG_I18N_PREFIX}.${entry.id}.title`,
    ...(description !== undefined && { description }),
    ...(registry.tenantGates.some(owns) && { tenancy: true as const }),
    ...(root !== undefined && {
      root: {
        id: root.id,
        title: root.title,
        ...(root.icon !== undefined && { icon: root.icon }),
        ...(root.description !== undefined && {
          description: root.description,
        }),
      },
    }),
    categories: categories.map((category) => ({
      id: category.fullId,
      title: category.title,
      ...(category.icon !== undefined && { icon: category.icon }),
      ...(category.category !== undefined && { category: category.category }),
    })),
    pages: pages.map((page) => ({
      id: page.fullId,
      title: page.title,
      blocks: page.blocks,
      ...(page.icon !== undefined && { icon: page.icon }),
      ...(page.description !== undefined && { description: page.description }),
      ...(page.category !== undefined && { category: page.category }),
    })),
    extensions: registry.extensions
      .filter(owns)
      .map(({ name, target }) => ({ name, target }))
      .sort(
        (left, right) =>
          left.target.localeCompare(right.target) ||
          left.name.localeCompare(right.name),
      ),
    settings: [...settingCategories, ...settingPages].sort((left, right) =>
      left.id.localeCompare(right.id),
    ),
  };
}

/**
 * The modules of a mockup as the viewer draws them: the spec's, in its order,
 * then each catalog module the runtime runs that the spec does not list, in
 * the catalog's order. A catalog module the runtime runs takes what it
 * registers from the registries the real menu is built from; one it does not
 * run is a store entry with the command that installs it. A custom module is
 * installed once the registries hold a root with its id, as the build
 * registers it. An id the catalog lacks and a catalog id listed again are
 * left out: the spec is refused for either.
 */
export function moduleStates(
  modules: readonly MockupSpecModule[],
  context: ModuleContext,
): MockupModule[] {
  const seen = new Set<string>();
  const listed = modules.flatMap((entry): MockupModule[] => {
    if (!isCatalogModule(entry)) {
      return [
        {
          kind: "custom",
          id: entry.id,
          title: entry.title,
          icon: entry.icon ?? DEFAULT_MODULE_ICON,
          ...(entry.description !== undefined && {
            description: entry.description,
          }),
          installed: context.registry.modules.some(
            (module) => module.id === entry.id,
          ),
        },
      ];
    }
    const found = context.catalog.find((candidate) => candidate.id === entry);
    if (!found || seen.has(entry)) return [];
    seen.add(entry);
    const owners = runningModuleIds(found.package, context.runtime);
    if (owners.size > 0) return [installedModule(found, owners, context)];
    const step = installStep(found.package, context.projectKind);
    return [
      {
        kind: "catalog",
        installed: false,
        id: found.id,
        package: found.package,
        icon: found.icon,
        title: `${CATALOG_I18N_PREFIX}.${found.id}.title`,
        ...(found.description !== undefined && {
          description: found.description,
        }),
        command: step.command,
        ...(context.projectKind === "embedded" && { manual: step.afterward }),
      },
    ];
  });
  const unlisted = context.catalog.flatMap((entry): MockupModule[] => {
    if (modules.includes(entry.id)) return [];
    const owners = runningModuleIds(entry.package, context.runtime);
    return owners.size > 0 ? [installedModule(entry, owners, context)] : [];
  });
  return [...listed, ...unlisted];
}

/** Whether a module of `modules` makes the app multi-tenant, so the viewer shows it in SaaS mode. */
export function hasTenancy(modules: readonly MockupModule[]): boolean {
  return modules.some(
    (module) =>
      module.kind === "catalog" && module.installed && module.tenancy === true,
  );
}

const MODULE_STATE_TITLE: Readonly<Record<ModuleNotRunning, string>> = {
  missing: "is not installed",
  unreadable: "cannot be checked",
  disabled: "is disabled",
  stopped: "is not running",
};

const MODULE_STATE_HINT: Readonly<Record<ModuleNotRunning, string>> = {
  missing: "Install the module",
  unreadable: "Fix antelope.config.ts",
  disabled: "Enable the module",
  stopped: "Read the backend log",
};

/** What a spec's `modules` make of a compile: their states, what refuses the spec, and what it only warns of. */
export interface CompiledModules {
  modules: MockupModule[];
  issues: MockupIssue[];
  warnings: MockupWarning[];
}

/**
 * The modules of a spec read against `context`: their states, an issue for an
 * id the catalog lacks or a custom module on a catalog id, and a warning for
 * each catalog module the project does not run, with the command that adds it.
 */
export function compileModules(
  modules: readonly MockupSpecModule[],
  context: ModuleContext,
): CompiledModules {
  const states = moduleStates(modules, context);
  const issues = catalogModuleIssues(modules, context.catalog).map(
    ({ path, ...rest }) => ({ path: jsonPointer(path), ...rest }),
  );
  const warnings = modules.flatMap((entry, index): MockupWarning[] => {
    if (!isCatalogModule(entry)) return [];
    const found = context.catalog.find((candidate) => candidate.id === entry);
    if (found === undefined) return [];
    const listed = { id: found.id, package: found.package };
    const reason = uninstalledModuleReason(listed, context);
    const state = moduleNotRunning(listed, context);
    if (reason === undefined || state === undefined) return [];
    const path = jsonPointer(["modules", index]);
    const remedy =
      state === "missing"
        ? `ask the user, then call mockup_install_modules with approved: true, which runs \`${installStep(found.package, context.projectKind).command}\``
        : "do what the warning says";
    return [
      {
        path,
        message: reason,
        fix: `${remedy}, or remove the module, { "op": "remove", "path": "${path}" }`,
        ...userText(
          `Module ${found.id} ${MODULE_STATE_TITLE[state]}`,
          MODULE_STATE_HINT[state],
        ),
      },
    ];
  });
  return { modules: states, issues, warnings };
}

/**
 * The catalog modules a raw spec's `modules` lists, in its order, each with
 * its package. A custom module, an id `catalog` lacks and an id listed again
 * are left out.
 */
export function listedCatalogModules(
  modules: unknown,
  catalog: ReadonlyArray<{ id: string; package: string }>,
): ListedCatalogModule[] {
  const ids = z
    .array(z.unknown())
    .catch([])
    .parse(modules)
    .flatMap((entry) => {
      const id = z.string().safeParse(entry);
      return id.success ? [id.data] : [];
    });
  const seen = new Set<string>();
  return ids.flatMap((id) => {
    const found = catalog.find((candidate) => candidate.id === id);
    if (!found || seen.has(id)) return [];
    seen.add(id);
    return [{ id: found.id, package: found.package }];
  });
}
