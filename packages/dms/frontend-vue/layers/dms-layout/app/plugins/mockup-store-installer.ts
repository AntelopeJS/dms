import { STORE_MODULE_INSTALLER } from "#dms-ui/app/entries/composables/block-preview/storeModuleInstaller";
import { useMockupStoreInstaller } from "../composables/page/useMockupStoreInstaller";

/**
 * Gives the UI layer this layer's store installs, so the mockup's module
 * store installs a module as the Modules page does.
 */
export default defineDmsPlugin(({ vueApp }) => {
  vueApp.provide(STORE_MODULE_INSTALLER, useMockupStoreInstaller);
});
