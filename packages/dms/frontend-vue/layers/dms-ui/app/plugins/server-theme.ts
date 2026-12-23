import { useAppConfig } from "@nuxt/ui/runtime/vue/composables/useAppConfig.js";
import { markRaw, toRaw } from "vue";

/**
 * Takes Nuxt UI's theme out of Vue's reactivity on the server, where nothing
 * follows a change of it: each component reads the whole theme of its kind to
 * style itself, and read it there through a proxy per object. The browser
 * keeps it reactive.
 */
export default defineDmsPlugin(() => {
  if (import.meta.env.SSR) markRaw(toRaw(useAppConfig()).ui);
});
