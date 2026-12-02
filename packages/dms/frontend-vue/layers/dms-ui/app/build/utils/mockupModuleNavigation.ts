import type {
  PreviewNavigationItem,
  PreviewNavigationModule,
  PreviewSettingsNavGroup,
  PreviewStoreModule,
  PreviewStorePage,
} from "./blockPreviewNavigation";
import type { MockupModule, MockupPageState } from "./mockup";
import { placeModule, providesTenancy } from "./mockupModules";

/** The fields of a page the module views read. */
export type ModulePage = Pick<
  MockupPageState,
  "id" | "title" | "icon" | "menu" | "place"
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

/** The i18n key of the settings navigation's own group, the dashboard's Settings title. */
export const SETTINGS_GROUP_LABEL = "$page.settings.title";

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
  };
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

function specPage(page: ModulePage): PreviewStorePage {
  return { ...itemOf(page), ownerOnly: page.place.kind === "module" };
}

/** The pages an installed module registers in the DMS runtime, listed on its card after the spec's own. */
function registeredPages(module: MockupModule): PreviewStorePage[] {
  if (module.kind !== "catalog" || !module.installed) return [];
  return module.pages.map((page) => ({
    id: page.id,
    label: page.title,
    ...(page.icon !== undefined && { icon: page.icon }),
    ownerOnly: false,
    registered: true as const,
  }));
}

/** The settings entries of an installed module: the pages it adds under `/settings`, in the registry's order. */
function settingsPages(
  module: MockupModule,
): Array<{ id: string; title: string; icon?: string }> {
  if (module.kind !== "catalog" || !module.installed) return [];
  return module.settings.filter((entry) => entry.kind === "page");
}

/**
 * The cards of the module store, one per module the mockup lists, in the
 * spec's order. A catalog module the project does not run is a card to
 * install: it carries the command that adds it, and lists what the spec's
 * pages add to it.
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
    installed: module.kind === "custom" || module.installed,
    ...(module.kind === "catalog" &&
      !module.installed && { command: module.command }),
    ...(providesTenancy(module) && { tenancy: true as const }),
    pages: [
      ...listedPages(module, pages).map(specPage),
      ...registeredPages(module),
    ],
    settings: settingsPages(module).map(({ title, icon }) => ({
      title,
      ...(icon !== undefined && { icon }),
    })),
  }));
}

/**
 * The settings navigation beside a page in the settings layout, as the
 * mockup's app has it: a group for each installed module that brings settings
 * pages, labelled with its title, listing them; a page of the spec that
 * extends one stands in for that entry, under the page's id so it is the
 * active one while the page is open. Then the Settings group, listing the
 * spec's settings pages and the settings extensions no module entry matches,
 * in the spec's order. A group with no entry is left out.
 */
export function settingsNavigation(
  modules: readonly MockupModule[],
  pages: readonly ModulePage[],
): PreviewSettingsNavGroup[] {
  const listed = pages.filter(
    (page) => page.menu !== false && isSettingsPage(page),
  );
  const matched = new Set<string>();
  const ofModules = modules.map((module): PreviewSettingsNavGroup => ({
    label: module.title,
    items: settingsPages(module).map(({ id, title, icon }) => {
      const standIn = listed.find(
        (page) => page.place.kind === "extension" && page.place.target === id,
      );
      if (standIn) matched.add(standIn.id);
      return {
        id: standIn?.id ?? id,
        label: title,
        ...(icon !== undefined && { icon }),
      };
    }),
  }));
  const own = listed.filter((page) => !matched.has(page.id)).map(itemOf);
  return [...ofModules, { label: SETTINGS_GROUP_LABEL, items: own }].filter(
    (group) => group.items.length > 0,
  );
}
