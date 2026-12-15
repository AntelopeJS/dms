import { useAppConfig } from "@nuxt/ui/runtime/vue/composables/useAppConfig.js";
import { isObject } from "#dms-core/app/utils/type-check";
import { toasterPositionFor } from "../build/mockups/studioToaster";

/** The default variants of Nuxt UI's toaster, which the layer's theme gives a position (`theme/surfaces.ts`). */
function toasterDefaults(appConfig: unknown) {
  const ui = isObject(appConfig) ? appConfig.ui : undefined;
  const toaster = isObject(ui) ? ui.toaster : undefined;
  const defaults = isObject(toaster) ? toaster.defaultVariants : undefined;
  if (!isObject(defaults)) {
    throw new TypeError("Nuxt UI's toaster has no default variants");
  }
  return defaults;
}

/**
 * Dev only: stacks every toast bottom left while the route is in the Studio,
 * and bottom right elsewhere. The toaster's corner belongs to the page, not to
 * a toast, so the route sets Nuxt UI's default position for the toaster.
 */
export default defineDmsPlugin(() => {
  const route = useDmsRoute();
  watch(
    () => route.path,
    (path) => {
      toasterDefaults(useAppConfig()).position = toasterPositionFor(path);
    },
    { immediate: true },
  );
});
