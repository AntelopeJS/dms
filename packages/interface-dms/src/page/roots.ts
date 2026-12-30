import {
  DefaultLayout,
  SettingsLayout,
} from "../component-options/page-layout";
import { internal } from "./categories";
import { createCategoryFunction } from "./internal/categories";
import { Category, RootPageController } from "./controllers";
import {
  moduleDefaultCategories,
  moduleRootCategories,
} from "./internal/registry";
import type { CategoryInfo, ModuleInfo } from "./types";

/**
 * Registers a module and creates the root its pages sit under, `modules.<id>`
 * at `/modules/<id>`. Call it before the class of any page that names the
 * module, which throws on a module it does not find.
 *
 * @returns The module's root category
 * @throws Error when a module is already registered under the same id
 */
export function RegisterModule(opts: ModuleInfo): CategoryInfo {
  if (moduleRootCategories.has(opts.id)) {
    throw new Error(`Module "${opts.id}" is already registered.`);
  }

  const moduleRoot = createCategoryFunction(opts.id, {
    displayName: opts.title,
    description: opts.description,
    icon: opts.icon,
    urlSlug: opts.id,
    type: "label",
    isModuleRoot: true,
    category: modulesCategory,
  });

  moduleRootCategories.set(opts.id, moduleRoot);

  if (opts.defaultCategory) {
    const defaultCategory = createCategoryFunction("pages", {
      displayName: opts.defaultCategory.displayName || "$menu.section.pages",
      icon: opts.defaultCategory.icon,
      order: opts.defaultCategory.order,
      urlSlug: opts.defaultCategory.urlSlug ?? "pages",
      type: "label",
      category: moduleRoot,
    });
    moduleDefaultCategories.set(opts.id, defaultCategory);
  }

  internal.RegisterModule.register(opts);

  return moduleRoot;
}

/**
 * The root of the application's own pages. It adds no segment to the URL, so a
 * page under it opens at `/<urlSlug>`. Your own root categories sort in the
 * menu against its `order` of 1.
 */
export const pagesCategory = createCategoryFunction("pages", {
  displayName: "$menu.section.pages",
  urlSlug: "/",
  order: 1,
  type: "label",
});

/**
 * The modules catalog page (`/modules`). `RegisterModule` creates the root of
 * each module under it, and only platform owners reach what it holds.
 */
export const modulesCategory = RootPageController(
  "modules",
  {
    displayName: "$modules.title",
    description: "$modules.intro",
    urlSlug: "/modules",
    icon: "i-ph-squares-four",
    order: 2,
    noComponentPermissions: true,
    isModuleRoot: true,
  },
  DefaultLayout(),
);

/**
 * The settings root, whose page is the settings overview. Every member opens
 * it (`memberAccess: "self"`): each of them holds account settings, and the
 * overview lists only the pages its caller can open. `"self"` keeps that to
 * the root: a page a project files directly under it (billing, say) keeps
 * needing its own grant.
 */
export const settingsCategory = RootPageController("settings", {
  displayName: "$page.settings.title",
  description: "$page.settings.intro",
  urlSlug: "/settings",
  icon: "i-ph-gear",
  order: 3,
  noComponentPermissions: true,
  memberAccess: "self",
  layout: SettingsLayout(),
});

/**
 * The settings of the workspace as a whole — members, invitations, roles —
 * next to the account settings each user keeps for themselves. A project adds
 * its workspace settings here (`category: workspaceSettingsCategory`) rather
 * than declaring a `settings.workspace` category of its own. A page declaring
 * a `module` cannot: registration throws for any page of a module under the
 * settings root. A module keeps its settings in its own sidebar, or
 * registers a workspace settings page without `module`.
 */
export const workspaceSettingsCategory = Category("workspace", {
  category: settingsCategory,
  displayName: "$page.settings.shell.workspace",
  description: "$page.settings.overview.workspace_description",
  urlSlug: "workspace",
  icon: "i-ph-buildings",
  order: 2,
});

/**
 * The account settings each user keeps for themselves (profile, security,
 * notifications), listed first among the settings, before the workspace ones.
 * `memberAccess: true` makes every page filed under it open to every member of
 * the workspace, with no grant of its own: file only a page every member may
 * reach here (`category: accountSettingsCategory`), and give a page that needs
 * a grant a category of your own or `workspaceSettingsCategory`.
 */
export const accountSettingsCategory = Category("user", {
  category: settingsCategory,
  displayName: "$page.settings.shell.account",
  description: "$page.settings.overview.account_description",
  urlSlug: "user",
  icon: "i-ph-users",
  order: 1,
  memberAccess: true,
});
