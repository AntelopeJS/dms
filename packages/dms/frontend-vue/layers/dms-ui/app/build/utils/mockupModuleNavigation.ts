import type {
  PreviewNavigationItem,
  PreviewNavigationModule,
  PreviewNavigationSection,
  PreviewSettingsNavGroup,
  PreviewStoreModule,
  PreviewStorePage,
} from "./blockPreviewNavigation";
import type { MockupModule, MockupPageState } from "./mockup";
import { placeModule, providesTenancy } from "./mockupModules";
import { type MockupSettings, settingsMenuWith } from "./mockupSettings";
import { buildSettingsGroups } from "./settingsGroups";

/** The fields of a page the module views read. */
export type ModulePage = Pick<
  MockupPageState,
  "id" | "title" | "icon" | "menu" | "place" | "generated"
>;

/** The module a page is listed under: its own, or the one its extended target belongs to; none for a page of the app or of Settings. */
export function moduleOfPage(
  page: Pick<ModulePage, "place">,
): string | undefined {
  return placeModule(page.place);
}

/** Whether the app's own sections list the page: a page of the app, or one that extends a page of the app. */
export function isAppPage(page: Pick<ModulePage, "place">): boolean {
  return (
    page.place.kind === "app" ||
    (page.place.kind === "extension" && page.place.menu === "app")
  );
}

/** Whether the Settings lists the page: one the spec adds under `/settings`, or one that extends a page of the dashboard's Settings. */
export function isSettingsPage(page: Pick<ModulePage, "place">): boolean {
  return (
    page.place.kind === "settings" ||
    (page.place.kind === "extension" && page.place.menu === "settings")
  );
}

function itemOf(page: ModulePage): PreviewNavigationItem {
  return { id: page.id, label: page.title, icon: page.icon };
}

function listedPages(
  module: Pick<MockupModule, "id">,
  pages: readonly ModulePage[],
): ModulePage[] {
  return pages.filter(
    (page) => page.menu !== false && moduleOfPage(page) === module.id,
  );
}

/** The pages `module` adds or extends, in the spec's order, each a sidebar entry; the sidebar leaves out a page with `menu: false`. */
export function modulePages(
  module: Pick<MockupModule, "id">,
  pages: readonly ModulePage[],
): PreviewNavigationItem[] {
  return listedPages(module, pages).map(itemOf);
}

/**
 * The module's pages as its root's menu groups them: the pages filed under no
 * category first, then a section per category the module registers, in menu
 * order, a page under the category it names; a category with no listed page
 * is left out. None when the module registers no category, or a page names
 * none it registers.
 */
function moduleSections(
  module: MockupModule,
  pages: readonly ModulePage[],
): PreviewNavigationSection[] | undefined {
  if (module.kind !== "catalog" || !module.installed) return undefined;
  if (module.categories.length === 0) return undefined;
  const listed = listedPages(module, pages);
  const filed = new Map(
    module.pages.map(({ id, category }) => [id, category] as const),
  );
  const known = new Set(module.categories.map(({ id }) => id));
  const categoryOf = (page: ModulePage): string | undefined => {
    const category = filed.get(
      page.place.kind === "extension" ? page.place.target : page.id,
    );
    return category !== undefined && known.has(category) ? category : undefined;
  };
  const sections: PreviewNavigationSection[] = [
    {
      items: listed
        .filter((page) => categoryOf(page) === undefined)
        .map(itemOf),
    },
    ...module.categories.map(({ id, title, icon }) => ({
      category: { id, title, ...(icon !== undefined && { icon }) },
      items: listed.filter((page) => categoryOf(page) === id).map(itemOf),
    })),
  ].filter((section) => section.items.length > 0);
  return sections;
}

/**
 * The module the sidebar draws as the dashboard does inside a module: the
 * module the page `active` belongs to, with its pages. None while no page is
 * open, for a page of the app or of Settings, and for a module the mockup
 * does not install.
 */
export function activeModule(
  modules: readonly MockupModule[],
  pages: readonly ModulePage[],
  active: string | undefined,
): PreviewNavigationModule | undefined {
  const page = pages.find((entry) => entry.id === active);
  const id = page && moduleOfPage(page);
  const module = modules.find((entry) => entry.id === id);
  if (!module) return undefined;
  return {
    id: module.id,
    title: module.title,
    icon: module.icon,
    items: modulePages(module, pages),
    ...sectionsOf(module, pages),
  };
}

function sectionsOf(
  module: MockupModule,
  pages: readonly ModulePage[],
): { sections: PreviewNavigationSection[] } | undefined {
  const sections = moduleSections(module, pages);
  return sections && { sections };
}

/** A sidebar widget as far as its module is concerned: the registered id and the module it is scoped to. */
export interface ModuleWidget {
  id: string;
  module?: string;
}

/** Whether a sidebar widget belongs to the module `id`: it is scoped to it, or its id is prefixed with `<id>:`. */
export function widgetBelongsTo(widget: ModuleWidget, id: string): boolean {
  return widget.module === id || widget.id.startsWith(`${id}:`);
}

/** The page as a card lists it: owner only for a spec page the module's root holds, not for one the viewer draws read-only from the registries. */
function storePage(page: ModulePage): PreviewStorePage {
  return {
    ...itemOf(page),
    ownerOnly: page.place.kind === "module" && page.generated !== true,
  };
}

/** The settings entries of an installed module: the pages it adds under `/settings`, in the registry's order. */
function settingsPages(
  module: MockupModule,
): Array<{ id: string; title: string; icon?: string }> {
  if (module.kind !== "catalog" || !module.installed) return [];
  return module.settings.filter((entry) => entry.kind === "page");
}

/**
 * The cards of the module store, one per module of the mockup, in its order.
 * A catalog module the project runs is installed and lists its pages the
 * viewer draws, those the spec adds or extends among them. A module to install,
 * a catalog module the project does not run or a custom one the build has not
 * created, lists what the spec's pages add to it; a catalog one carries the
 * command that adds it. A custom module the build created is installed.
 */
export function storeModules(
  modules: readonly MockupModule[],
  pages: readonly ModulePage[],
): PreviewStoreModule[] {
  return modules.map((module) => ({
    id: module.id,
    title: module.title,
    icon: module.icon,
    ...(module.description !== undefined && {
      description: module.description,
    }),
    ...(module.kind === "catalog" && { package: module.package }),
    installed: module.installed,
    ...(module.kind === "catalog" &&
      !module.installed && {
        command: module.command,
        ...(module.manual !== undefined && { manual: module.manual }),
      }),
    ...(providesTenancy(module) && { tenancy: true as const }),
    pages: listedPages(module, pages).map(storePage),
    settings: settingsPages(module).map(({ title, icon }) => ({
      title,
      ...(icon !== undefined && { icon }),
    })),
  }));
}

/**
 * The settings navigation beside a page in the settings layout, as the real
 * dashboard builds it from its menu under the settings root: a group for each
 * category in menu order, then the pages filed directly under the root. The
 * spec's settings pages join the group of the section they name, the
 * Account's or the Workspace's (created when the menu lacks it), or the
 * root's pages, after the real ones, in the spec's order; a page of the spec that extends a real settings page stands
 * in for that entry, under the page's id so it is the active one while the
 * page is open, and one that extends a page the menu lacks is listed with
 * the root's pages. A group with no entry is left out.
 */
export function settingsNavigation(
  settings: MockupSettings | undefined,
  pages: readonly ModulePage[],
): PreviewSettingsNavGroup[] {
  const listed = pages.filter(
    (page) => page.menu !== false && isSettingsPage(page),
  );
  const standIns = new Map<string, string>();
  for (const page of listed) {
    if (page.place.kind === "extension" && !standIns.has(page.place.target)) {
      standIns.set(page.place.target, page.id);
    }
  }
  const menu = settingsMenuWith(
    settings?.menu,
    listed.flatMap(({ id, title, icon, place }) =>
      place.kind === "settings"
        ? [
            {
              id,
              title,
              ...(icon !== undefined && { icon }),
              ...(place.section !== undefined && { section: place.section }),
            },
          ]
        : [],
    ),
  );
  const matched = new Set<string>();
  const groups = buildSettingsGroups(menu).map(
    (group): PreviewSettingsNavGroup & { isRoot: boolean } => ({
      label: group.label,
      isRoot: group.id === menu.fullId,
      items: group.pages.map((page) => {
        const standIn = standIns.get(page.fullId);
        if (standIn) matched.add(standIn);
        return {
          id: standIn ?? page.fullId,
          label: page.label,
          icon: page.icon,
        };
      }),
    }),
  );
  const unmatched = listed
    .filter((page) => page.place.kind === "extension" && !matched.has(page.id))
    .map(itemOf);
  const root = groups.find((group) => group.isRoot);
  if (root) root.items.push(...unmatched);
  else groups.push({ label: menu.displayName, isRoot: true, items: unmatched });
  return groups
    .filter((group) => group.items.length > 0)
    .map(({ label, items }) => ({ label, items }));
}
