import { defu } from "defu";
import { computed } from "vue";
import {
  defaultThemeContext,
  injectThemeContext,
  provideThemeContext,
} from "@nuxt/ui/runtime/composables/useComponentProps.js";
import { DMS_ATOM_DEFAULTS } from "../../utils/designAtomDefaults";
import { isStudioPath } from "../../utils/mockupLinks";

/**
 * Draws the atoms under the calling component as the DMS default draws them
 * while the route is in the Studio, over the variant and color the platform
 * design system's settings give them through the app config, and leaves them
 * to the app config elsewhere. A component the Studio draws outside its
 * layout, such as an overlay, calls it too.
 *
 * @internal
 */
export function useStudioAtoms(): void {
  const route = useDmsRoute();
  const parent = injectThemeContext();
  provideThemeContext({
    defaults: computed(() =>
      isStudioPath(route.path)
        ? defu(DMS_ATOM_DEFAULTS, parent.defaults.value)
        : parent.defaults.value,
    ),
  });
}

/**
 * Gives the atoms under the calling component, the content of a design
 * surface, the variant and color the app config gives them, the platform
 * design system's, under the Studio's ({@link useStudioAtoms}): a surface
 * draws the design, not the Studio.
 *
 * @internal
 */
export function useDesignSurfaceAtoms(): void {
  provideThemeContext(defaultThemeContext);
}
