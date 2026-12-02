import { inject, type InjectionKey, type Ref } from "vue";

/** How the mockup's module store installs a catalog module. */
export interface StoreModuleInstaller {
  /**
   * Installs catalog module `id` as the dashboard's Modules page does: a
   * confirmation that, when the module needs interfaces no running module
   * implements, offers the modules that implement each. Once the frontend
   * serves the new module, the frame reloads to draw its widgets and pages.
   * Resolves once the install started, or when the user cancelled.
   */
  install: (id: string) => Promise<void>;
  /** The id of the module the store installs, until the frame reloads or the install fails. */
  installing: Readonly<Ref<string | undefined>>;
  /** The error the store's last operation on `id` ended with, as the Modules page shows it. */
  errorOf: (id: string) => string | undefined;
}

/**
 * The extension point the mockup's module store installs through. The store
 * operations, their dialogs and the reload once the frontend serves a module
 * belong to the layout layer, above this one: that layer provides a
 * composable at the app level (`app.provide(STORE_MODULE_INSTALLER, ...)`).
 * Without a provider, the store offers no Install.
 */
export const STORE_MODULE_INSTALLER: InjectionKey<() => StoreModuleInstaller> =
  Symbol("dms-store-module-installer");

/** The installer of the layout layer; none without a provider. Call it in a component setup. */
export function useStoreModuleInstaller(): StoreModuleInstaller | undefined {
  return inject(STORE_MODULE_INSTALLER, undefined)?.();
}
