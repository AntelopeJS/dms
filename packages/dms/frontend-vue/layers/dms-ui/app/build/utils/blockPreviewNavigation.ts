import {
  isBoolean,
  isNumber,
  isString,
} from "../../../../dms-core/app/utils/type-check";
import type { PreviewSketch } from "./blockPreview";
import { isMockupTenants, type MockupTenant } from "./mockupTenants";
import {
  isOptionalFooterPlacement,
  isOptionalString,
  isRecord,
} from "./recordGuards";

/** One entry of the sidebar the preview draws around the blocks. */
export interface PreviewNavigationItem {
  id: string;
  label: string;
  icon?: string;
}

/** A group of the settings navigation beside a page in the settings layout: its label, an i18n key (`$…`) or a literal, over its entries. */
export interface PreviewSettingsNavGroup {
  label: string;
  items: PreviewNavigationItem[];
}

/** A category of the sidebar: the header its entries are listed under. */
export interface PreviewNavigationCategory {
  id: string;
  title: string;
  icon?: string;
  /** `"footer"` draws the section pinned at the bottom of the sidebar. */
  placement?: "footer";
}

/** A section of the sidebar: a category and its entries, or the default section's entries. */
export interface PreviewNavigationSection {
  /** None for the default section, which holds the pages without a category. */
  category?: PreviewNavigationCategory;
  items: PreviewNavigationItem[];
}

/**
 * The module the current page belongs to. The sidebar then draws as the
 * dashboard does inside a module: the module's icon and title over its pages,
 * and a Back entry to the module store.
 */
export interface PreviewNavigationModule {
  id: string;
  title: string;
  icon: string;
  items: PreviewNavigationItem[];
  /** The module's menu as the real one groups it: the pages without a category, then one section per category in menu order. Absent when the module registers no category. */
  sections?: PreviewNavigationSection[];
}

/** A settings entry a module brings, as its store card names it. */
export interface PreviewStoreSetting {
  title: string;
  icon?: string;
}

/**
 * A page a module's store card lists: a sidebar entry, marked owner only when
 * the module's root holds it and not when it extends a page elsewhere.
 */
export interface PreviewStorePage extends PreviewNavigationItem {
  ownerOnly: boolean;
}

/**
 * A module as the module store draws its card, and as the Modules button
 * counts it. A catalog module the project runs is `installed`. One to install,
 * a catalog module the project does not run or a custom one the spec adds, is
 * `installed: false`; a catalog one carries the command that installs it, and
 * its card offers to install it.
 */
export interface PreviewStoreModule {
  id: string;
  title: string;
  icon: string;
  description?: string;
  /** The npm package the build installs; none for a custom module. */
  package?: string;
  installed: boolean;
  /** The command that adds it in this project; only for a catalog module the project does not run, none for a custom one. */
  command?: string;
  /** What is left to do by hand after {@link command}, in a project whose module list the store cannot write; the card then offers no Install. */
  manual?: string;
  /** The module runs and owns a tenant access gate: the app is multi-tenant. */
  tenancy?: true;
  /** The pages it adds, extends or registers, in order; the first one the mockup draws opens when the card is picked. */
  pages: PreviewStorePage[];
  settings: PreviewStoreSetting[];
}

/** How many rows of a tenant-scoped entity the active tenant sees, out of all of them. */
export interface PreviewHiddenRows {
  entity: string;
  shown: number;
  total: number;
}

/**
 * SaaS mode as the sidebar and the banner draw it: the workspaces the
 * switcher lists, the id of the active one, and the rows its page hides.
 */
export interface PreviewWorkspace {
  tenants: MockupTenant[];
  active: string;
  hidden: PreviewHiddenRows[];
  /** The spec names the workspace itself, with no tenancy module: the switcher draws it and opens nothing. */
  fixed?: true;
}

function isHiddenRows(value: unknown): value is PreviewHiddenRows {
  return (
    isRecord(value) &&
    isString(value.entity) &&
    isNumber(value.shown) &&
    Number.isFinite(value.shown) &&
    isNumber(value.total) &&
    Number.isFinite(value.total)
  );
}

/** Whether `value` is a workspace a sidebar may carry: its tenants and the rows it hides, each read. */
export function isPreviewWorkspace(value: unknown): value is PreviewWorkspace {
  return (
    isRecord(value) &&
    isMockupTenants(value.tenants) &&
    isString(value.active) &&
    (value.fixed === undefined || value.fixed === true) &&
    Array.isArray(value.hidden) &&
    value.hidden.every(isHiddenRows)
  );
}

function isNavigationItem(value: unknown): value is PreviewNavigationItem {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.label) &&
    isOptionalString(value.icon)
  );
}

/** Whether `value` is a list of sidebar entries, each read. */
export function isNavigationItems(
  value: unknown,
): value is PreviewNavigationItem[] {
  return Array.isArray(value) && value.every(isNavigationItem);
}

function isNavigationCategory(
  value: unknown,
): value is PreviewNavigationCategory {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.title) &&
    isOptionalString(value.icon) &&
    isOptionalFooterPlacement(value.placement)
  );
}

export function isNavigationSection(
  value: unknown,
): value is PreviewNavigationSection {
  return (
    isRecord(value) &&
    (value.category === undefined || isNavigationCategory(value.category)) &&
    isNavigationItems(value.items)
  );
}

export function isNavigationModule(
  value: unknown,
): value is PreviewNavigationModule {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.title) &&
    isString(value.icon) &&
    isNavigationItems(value.items) &&
    (value.sections === undefined ||
      (Array.isArray(value.sections) &&
        value.sections.every(isNavigationSection)))
  );
}

function isStoreSetting(value: unknown): value is PreviewStoreSetting {
  return (
    isRecord(value) && isString(value.title) && isOptionalString(value.icon)
  );
}

function isStorePage(value: unknown): value is PreviewStorePage {
  return (
    isNavigationItem(value) && isRecord(value) && isBoolean(value.ownerOnly)
  );
}

/** Whether `value` is a module card of the store, every page and setting read. */
export function isStoreModule(value: unknown): value is PreviewStoreModule {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.title) &&
    isString(value.icon) &&
    isOptionalString(value.description) &&
    isOptionalString(value.package) &&
    isBoolean(value.installed) &&
    isOptionalString(value.command) &&
    isOptionalString(value.manual) &&
    (value.tenancy === undefined || value.tenancy === true) &&
    Array.isArray(value.pages) &&
    value.pages.every(isStorePage) &&
    Array.isArray(value.settings) &&
    value.settings.every(isStoreSetting)
  );
}

/** Whether `value` is a sketch the preview draws: its markup, its style sheet, its caption and a finite frame height. */
export function isPreviewSketch(value: unknown): value is PreviewSketch {
  return (
    isRecord(value) &&
    isString(value.html) &&
    isOptionalString(value.css) &&
    isOptionalString(value.caption) &&
    isNumber(value.height) &&
    Number.isFinite(value.height)
  );
}

/** A sketch the sidebar draws among its widgets, `caption` over it. */
export interface PreviewSidebarWidget extends PreviewSketch {
  id: string;
}

/** A button the top bar draws among the header's actions, after the real ones. */
export interface PreviewTopBarAction {
  id: string;
  icon: string;
  /** The tooltip and the accessible name. */
  label: string;
  /** `"dot"`, or the count the button carries (a count past 99 reads `99+`). */
  badge?: "dot" | number;
  /** The id of the page a click opens. */
  page?: string;
  /** The sketch a click opens under the button, in place of a page. */
  popover?: PreviewSketch;
}

/** A chip the dock draws after the registered widgets: its sketch is the card it unfolds. */
export interface PreviewDockWidget extends PreviewSketch {
  id: string;
  icon: string;
  /** The chip's tooltip and accessible name. */
  label: string;
  badge?: "dot";
  /** The sketch a click opens beside the chip. */
  popover?: PreviewSketch;
}

/** The sidebar the preview draws around the blocks, as a dashboard does. */
export interface PreviewNavigation {
  title?: string;
  /** The default section first, then each category in the menu's order. */
  sections: PreviewNavigationSection[];
  /**
   * The settings navigation beside a page in the settings layout, in place of
   * the host app's own; inert. The entry of the active page is `active`.
   */
  settingsNav?: PreviewSettingsNavGroup[];
  /** The module the active page belongs to: the sidebar draws as inside a module, its pages instead of the app's menu. */
  module?: PreviewNavigationModule;
  /** The mockup's modules, installed or to install: the Modules button counts them and the module store lists them. */
  modules?: PreviewStoreModule[];
  /** The module store is open, drawn in place of the page. */
  store?: true;
  /** The id of the entry drawn as the current one. */
  active?: string;
  /** The sidebar edits its sections, each change posted as a `section-edit`. */
  editable?: boolean;
  /** Sketches the spec adds below the sidebar's own widgets. */
  widgets?: PreviewSidebarWidget[];
  /** Buttons the spec adds to the top bar, after the header actions the installed modules register. */
  topBarActions?: PreviewTopBarAction[];
  /** Chips the spec adds to the dock, after the app widgets the installed modules register. */
  dockWidgets?: PreviewDockWidget[];
  /** The catalog modules the mockup lacks, neither run by the project nor listed by the spec: the sidebar, the top bar and the dock draw no widget, action or chip of theirs. */
  absentModules?: string[];
  /** SaaS mode: the workspace the switcher widget lists, and a banner above the page. */
  workspace?: PreviewWorkspace;
}

function isSidebarWidget(value: unknown): value is PreviewSidebarWidget {
  return isRecord(value) && isString(value.id) && isPreviewSketch(value);
}

function isOptionalList(
  value: Parameters<typeof isRecord>[0],
  isItem: (item: Parameters<typeof isRecord>[0]) => boolean,
): boolean {
  return value === undefined || (Array.isArray(value) && value.every(isItem));
}

function isTopBarAction(value: unknown): value is PreviewTopBarAction {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.icon) &&
    isString(value.label) &&
    (value.badge === undefined ||
      value.badge === "dot" ||
      (isNumber(value.badge) &&
        Number.isInteger(value.badge) &&
        value.badge >= 1)) &&
    isOptionalString(value.page) &&
    (value.popover === undefined || isPreviewSketch(value.popover))
  );
}

function isDockWidget(value: unknown): value is PreviewDockWidget {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.icon) &&
    isString(value.label) &&
    (value.badge === undefined || value.badge === "dot") &&
    isPreviewSketch(value) &&
    (value.popover === undefined || isPreviewSketch(value.popover))
  );
}

type PreviewNavigationPages = Pick<
  PreviewNavigation,
  | "title"
  | "active"
  | "editable"
  | "sections"
  | "settingsNav"
  | "widgets"
  | "topBarActions"
  | "dockWidgets"
  | "absentModules"
>;

type PreviewNavigationModules = Pick<
  PreviewNavigation,
  "module" | "modules" | "store" | "workspace"
>;

function isSettingsNavGroup(value: unknown): value is PreviewSettingsNavGroup {
  return (
    isRecord(value) && isString(value.label) && isNavigationItems(value.items)
  );
}

function isSettingsNav(value: unknown): value is PreviewSettingsNavGroup[] {
  return Array.isArray(value) && value.every(isSettingsNavGroup);
}

function isNavigationPages(value: unknown): value is PreviewNavigationPages {
  return (
    isRecord(value) &&
    isOptionalString(value.title) &&
    isOptionalString(value.active) &&
    (value.editable === undefined || value.editable === true) &&
    Array.isArray(value.sections) &&
    value.sections.every(isNavigationSection) &&
    (value.settingsNav === undefined || isSettingsNav(value.settingsNav)) &&
    isOptionalList(value.widgets, isSidebarWidget) &&
    isOptionalList(value.topBarActions, isTopBarAction) &&
    isOptionalList(value.dockWidgets, isDockWidget) &&
    isOptionalList(value.absentModules, isString)
  );
}

function isNavigationModules(
  value: unknown,
): value is PreviewNavigationModules {
  return (
    isRecord(value) &&
    (value.module === undefined || isNavigationModule(value.module)) &&
    (value.modules === undefined ||
      (Array.isArray(value.modules) && value.modules.every(isStoreModule))) &&
    (value.store === undefined || value.store === true) &&
    (value.workspace === undefined || isPreviewWorkspace(value.workspace))
  );
}

/** Whether `value` is a sidebar a `render` may carry, every entry checked. */
export function isPreviewNavigation(
  value: unknown,
): value is PreviewNavigationPages & PreviewNavigationModules {
  return isNavigationPages(value) && isNavigationModules(value);
}
