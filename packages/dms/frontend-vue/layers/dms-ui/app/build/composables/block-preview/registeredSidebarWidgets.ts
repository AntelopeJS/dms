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
