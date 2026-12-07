import { isBoolean, isString } from "../../../../dms-core/app/utils/type-check";
import { isOptionalString, isRecord } from "./recordGuards";
import {
  isMockupSettingsSection,
  type MockupSettingsSection,
} from "./mockupSettingsSections";

/** The root a module registers with `RegisterModule`, as the runtime holds it. */
export interface MockupModuleRoot {
  id: string;
  /** As registered, an i18n key (`$…`) included. */
  title: string;
  icon?: string;
  description?: string;
}

/** A category an installed module registers outside `/settings`, a heading of its root's menu. */
export interface MockupModuleCategory {
  /** The category's full id, such as `saas.billing`. */
  id: string;
  /** As registered, an i18n key (`$…`) included. */
  title: string;
  icon?: string;
  /** The full id of the category it is filed under. */
  category?: string;
}

/** A page an installed module owns outside `/settings`. */
export interface MockupModulePage {
  /** The page's full id, such as `saas.billing`. */
  id: string;
  title: string;
  icon?: string;
  description?: string;
  /** The full id of the category the page is filed under. */
  category?: string;
  /** The keys of the blocks the page declares. */
  blocks: string[];
}

/** A page extension an installed module registers: its name and the full id of the page it extends. */
export interface MockupModuleExtension {
  name: string;
  target: string;
}

/** A category or a page an installed module adds under the settings root. */
export interface MockupModuleSetting {
  /** The entry's full id, such as `settings.workspace.billing`. */
  id: string;
  title: string;
  icon?: string;
  kind: "category" | "page";
  /** The full id of the category it is filed under. */
  category?: string;
}

/** A module the spec defines. */
export interface MockupCustomModule {
  kind: "custom";
  id: string;
  title: string;
  icon: string;
  description?: string;
  /** Whether the project runs it: the build created it and its root is registered. */
  installed: boolean;
}

/** A catalog module the project does not run: what the store offers, and the command that installs it. */
export interface MockupMissingModule {
  kind: "catalog";
  installed: false;
  /** The catalog id, which is the id of the module's `RegisterModule` root. */
  id: string;
  package: string;
  icon: string;
  /** The store's i18n key for the module's name. */
  title: string;
  /** The package's npm description, when npm can say. */
  description?: string;
  /** The command that adds it in this project: `ajs project modules add <package>`, or `pnpm add <package>` in an embedded one. */
  command: string;
  /** What is left to do by hand after the command, in an embedded project, whose module list the store cannot write: the card then offers no Install. */
  manual?: string;
}

/** A catalog module the project runs, with what it registers in the DMS runtime. */
export interface MockupInstalledModule {
  kind: "catalog";
  installed: true;
  id: string;
  package: string;
  icon: string;
  /** The module root's title, as registered. */
  title: string;
  description?: string;
  /** The module owns a tenant access gate: the viewer shows the app in SaaS mode. */
  tenancy?: true;
  root?: MockupModuleRoot;
  /** The categories it registers outside `/settings`, in menu order. */
  categories: MockupModuleCategory[];
  pages: MockupModulePage[];
  extensions: MockupModuleExtension[];
  settings: MockupModuleSetting[];
}

/** A module the mockup lists, as the module store and the sidebar draw it. */
export type MockupModule =
  MockupCustomModule | MockupMissingModule | MockupInstalledModule;

/** Where in the menu an extended page is listed. */
export type MockupExtensionMenu = "app" | "settings" | { module: string };

/**
 * Where a page lives. `app`: the spec's sections. `module`: `/modules/<module>`,
 * owner only. `settings`: `/settings/<id>`, or `/settings/user/<id>` and
 * `/settings/workspace/<id>` for a `section`, listed under the dashboard's
 * Settings. `extension`: the existing page `target`, with the blocks the
 * spec's extending pages inject into it, listed where `menu` says.
 */
export type MockupPagePlace =
  | { kind: "app" }
  | { kind: "module"; module: string }
  | { kind: "settings"; section?: MockupSettingsSection }
  | { kind: "extension"; target: string; menu: MockupExtensionMenu };

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isString);
}

function isModuleRoot(value: unknown): value is MockupModuleRoot {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.title) &&
    isOptionalString(value.icon) &&
    isOptionalString(value.description)
  );
}

function isModuleCategory(value: unknown): value is MockupModuleCategory {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.title) &&
    isOptionalString(value.icon) &&
    isOptionalString(value.category)
  );
}

function isModulePage(value: unknown): value is MockupModulePage {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.title) &&
    isOptionalString(value.icon) &&
    isOptionalString(value.description) &&
    isOptionalString(value.category) &&
    isStringList(value.blocks)
  );
}

function isModuleExtension(value: unknown): value is MockupModuleExtension {
  return isRecord(value) && isString(value.name) && isString(value.target);
}

function isModuleSetting(value: unknown): value is MockupModuleSetting {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.title) &&
    isOptionalString(value.icon) &&
    (value.kind === "category" || value.kind === "page") &&
    isOptionalString(value.category)
  );
}

function isInstalledModule(value: unknown): value is MockupInstalledModule {
  return (
    isRecord(value) &&
    value.kind === "catalog" &&
    value.installed === true &&
    isString(value.id) &&
    isString(value.package) &&
    isString(value.icon) &&
    isString(value.title) &&
    isOptionalString(value.description) &&
    (value.tenancy === undefined || value.tenancy === true) &&
    (value.root === undefined || isModuleRoot(value.root)) &&
    Array.isArray(value.categories) &&
    value.categories.every(isModuleCategory) &&
    Array.isArray(value.pages) &&
    value.pages.every(isModulePage) &&
    Array.isArray(value.extensions) &&
    value.extensions.every(isModuleExtension) &&
    Array.isArray(value.settings) &&
    value.settings.every(isModuleSetting)
  );
}

function isMissingModule(value: unknown): value is MockupMissingModule {
  return (
    isRecord(value) &&
    value.kind === "catalog" &&
    value.installed === false &&
    isString(value.id) &&
    isString(value.package) &&
    isString(value.icon) &&
    isString(value.title) &&
    isOptionalString(value.description) &&
    isString(value.command) &&
    isOptionalString(value.manual)
  );
}

function isCustomModule(value: unknown): value is MockupCustomModule {
  return (
    isRecord(value) &&
    value.kind === "custom" &&
    isString(value.id) &&
    isString(value.title) &&
    isString(value.icon) &&
    isOptionalString(value.description) &&
    isBoolean(value.installed)
  );
}

function isModule(value: unknown): value is MockupModule {
  return (
    isCustomModule(value) || isMissingModule(value) || isInstalledModule(value)
  );
}

/** Whether `value` is a list of the mockup's modules, each read. */
export function isMockupModules(value: unknown): value is MockupModule[] {
  return Array.isArray(value) && value.every(isModule);
}

/** Whether a module makes the app multi-tenant, so the viewer shows it in SaaS mode: it runs, and owns a tenant access gate. */
export function providesTenancy(module: MockupModule): boolean {
  return (
    module.kind === "catalog" && module.installed && module.tenancy === true
  );
}

function isExtensionMenu(value: unknown): value is MockupExtensionMenu {
  return (
    value === "app" ||
    value === "settings" ||
    (isRecord(value) && isString(value.module))
  );
}

/** Whether `value` is a page's place. */
export function isPagePlace(value: unknown): value is MockupPagePlace {
  if (!isRecord(value)) return false;
  if (value.kind === "app") return true;
  if (value.kind === "settings") {
    return (
      value.section === undefined || isMockupSettingsSection(value.section)
    );
  }
  if (value.kind === "module") return isString(value.module);
  return (
    value.kind === "extension" &&
    isString(value.target) &&
    isExtensionMenu(value.menu)
  );
}

/** The module a page's place lists it under, none for a page of the app's menu or of Settings. */
export function placeModule(place: MockupPagePlace): string | undefined {
  if (place.kind === "module") return place.module;
  if (place.kind !== "extension") return undefined;
  return place.menu === "app" || place.menu === "settings"
    ? undefined
    : place.menu.module;
}
