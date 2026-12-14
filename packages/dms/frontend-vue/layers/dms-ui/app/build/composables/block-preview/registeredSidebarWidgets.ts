import { inject, type InjectionKey, type Ref, ref } from "vue";
import type { ModuleWidget } from "../../utils/mockupModuleNavigation";

/**
 * The extension point the mockup's module store reads the dashboard's
 * registered sidebar widgets through. The registry belongs to the layout
 * layer, above this one: that layer provides its widgets at the app level
 * (`app.provide(REGISTERED_SIDEBAR_WIDGETS, widgets)`). Without a provider,
 * no widget is registered.
 */
export const REGISTERED_SIDEBAR_WIDGETS: InjectionKey<
  Readonly<Ref<readonly ModuleWidget[]>>
> = Symbol("dms-registered-sidebar-widgets");

/** The sidebar widgets the dashboard registered; none without a provider. Call it in a component setup. */
export function useRegisteredSidebarWidgets(): Readonly<
  Ref<readonly ModuleWidget[]>
> {
  return inject(REGISTERED_SIDEBAR_WIDGETS, ref([]));
}

/** A header action or an app widget as far as the module store is concerned: the registered id, the module it belongs to, and how its card names it. */
export interface RegisteredChromeEntry extends ModuleWidget {
  icon: string;
  /** A plain literal, or an i18n key when prefixed with `$`. */
  label: string;
}

/**
 * The extension point the module store reads the dashboard's registered header
 * actions through, provided at the app level as
 * {@link REGISTERED_SIDEBAR_WIDGETS} is. Without a provider, none is registered.
 */
export const REGISTERED_HEADER_ACTIONS: InjectionKey<
  Readonly<Ref<readonly RegisteredChromeEntry[]>>
> = Symbol("dms-registered-header-actions");

/**
 * The extension point the module store reads the dashboard's registered app
 * widgets (the dock's chips) through, provided at the app level as
 * {@link REGISTERED_SIDEBAR_WIDGETS} is. Without a provider, none is registered.
 */
export const REGISTERED_APP_WIDGETS: InjectionKey<
  Readonly<Ref<readonly RegisteredChromeEntry[]>>
> = Symbol("dms-registered-app-widgets");

/** The header actions the dashboard registered; none without a provider. Call it in a component setup. */
export function useRegisteredHeaderActions(): Readonly<
  Ref<readonly RegisteredChromeEntry[]>
> {
  return inject(REGISTERED_HEADER_ACTIONS, ref([]));
}

/** The app widgets the dashboard registered; none without a provider. Call it in a component setup. */
export function useRegisteredAppWidgets(): Readonly<
  Ref<readonly RegisteredChromeEntry[]>
> {
  return inject(REGISTERED_APP_WIDGETS, ref([]));
}
