import {
  REGISTERED_APP_WIDGETS,
  REGISTERED_HEADER_ACTIONS,
  REGISTERED_SIDEBAR_WIDGETS,
} from "#dms-ui/app/entries/composables/block-preview/registeredSidebarWidgets";

/**
 * Gives the UI layer the sidebar widgets, header actions and app widgets
 * registered with this layer's registries, so the mockup's module store lists
 * the real ones of each installed module.
 */
export default defineDmsPlugin(({ vueApp }) => {
  vueApp.provide(REGISTERED_SIDEBAR_WIDGETS, useSidebarWidgets().widgets);
  vueApp.provide(REGISTERED_HEADER_ACTIONS, useHeaderActions().actions);
  vueApp.provide(REGISTERED_APP_WIDGETS, useAppWidgets().widgets);
});
