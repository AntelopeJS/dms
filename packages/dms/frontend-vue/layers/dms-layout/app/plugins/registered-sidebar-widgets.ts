import { REGISTERED_SIDEBAR_WIDGETS } from "#dms-ui/app/entries/composables/block-preview/registeredSidebarWidgets";

/**
 * Gives the UI layer the sidebar widgets registered with this layer's
 * registry, so the mockup's module store lists the real widgets of each
 * installed module.
 */
export default defineDmsPlugin(({ vueApp }) => {
  vueApp.provide(REGISTERED_SIDEBAR_WIDGETS, useSidebarWidgets().widgets);
});
