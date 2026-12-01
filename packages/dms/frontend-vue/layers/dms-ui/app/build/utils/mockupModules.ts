import { isNumber, isString } from "../../../../dms-core/app/utils/type-check";
import { isOptionalString, isRecord } from "./recordGuards";

/** A settings page a module adds under `/settings`: its full page id, its title and its icon. */
export interface MockupModuleSettingsPage {
  id: string;
  title: string;
  icon: string;
}

/** Where in the sidebar a module's widget sits. */
export type MockupWidgetPosition = "above-search" | "below-search";

/**
 * A widget an installed module puts in the sidebar. Its `id` is the id of the
 * real widget it stands for, so the sidebar hides that one in its favour.
 */
export type MockupModuleWidget =
  | { id: string; kind: "workspace-switcher"; position: MockupWidgetPosition }
  | {
      id: string;
      kind: "sketch";
      title?: string;
      /** Checked markup: empty when the manifest's was refused. */
      html: string;
      css?: string;
      /** Frame height in CSS pixels. */
      height?: number;
      position: MockupWidgetPosition;
    };

/** A module the mockup installs, as the module store and the sidebar draw it. */
export interface MockupModule {
  /** The catalog id, or the id of the module the spec defines. */
  id: string;
  title: string;
  icon: string;
  description?: string;
  /** The npm package building the mockup installs; a spec's own module has none. */
  package?: string;
  /** Installing the module makes the app multi-tenant: the viewer shows SaaS mode. */
  tenancy?: true;
  widgets: MockupModuleWidget[];
  settings: MockupModuleSettingsPage[];
}

/** Where in the menu an extended page is listed. */
export type MockupExtensionMenu = "app" | "settings" | { module: string };

/**
 * Where a page lives. `app`: the spec's sections. `module`: `/modules/<module>`,
 * owner only. `settings`: `/settings/<id>`, listed under the dashboard's
 * Settings. `extension`: the existing page `target`, with the blocks the
 * spec's extending pages inject into it, listed where `menu` says.
 */
export type MockupPagePlace =
  | { kind: "app" }
  | { kind: "module"; module: string }
  | { kind: "settings" }
  | { kind: "extension"; target: string; menu: MockupExtensionMenu };

function isWidgetPosition(
  value: Parameters<typeof isString>[0],
): value is MockupWidgetPosition {
  return value === "above-search" || value === "below-search";
}

function isModuleWidget(value: unknown): value is MockupModuleWidget {
  if (!isRecord(value) || !isString(value.id)) return false;
  if (!isWidgetPosition(value.position)) return false;
  if (value.kind === "workspace-switcher") return true;
  return (
    value.kind === "sketch" &&
    isString(value.html) &&
    isOptionalString(value.title) &&
    isOptionalString(value.css) &&
    (value.height === undefined || isNumber(value.height))
  );
}

function isSettingsPage(value: unknown): value is MockupModuleSettingsPage {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.title) &&
    isString(value.icon)
  );
}

function isModule(value: unknown): value is MockupModule {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.title) &&
    isString(value.icon) &&
    isOptionalString(value.description) &&
    isOptionalString(value.package) &&
    (value.tenancy === undefined || value.tenancy === true) &&
    Array.isArray(value.widgets) &&
    value.widgets.every(isModuleWidget) &&
    Array.isArray(value.settings) &&
    value.settings.every(isSettingsPage)
  );
}

/** Whether `value` is a list of installed modules, each read. */
export function isMockupModules(value: unknown): value is MockupModule[] {
  return Array.isArray(value) && value.every(isModule);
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
  if (value.kind === "app" || value.kind === "settings") return true;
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
