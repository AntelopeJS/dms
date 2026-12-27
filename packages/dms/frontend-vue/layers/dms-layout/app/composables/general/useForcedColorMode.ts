import type { ColorMode } from "@antelopejs/dms-design";
import design from "virtual:dms-design";
import { type ComputedRef, computed, shallowRef } from "vue";
import { isPreviewPath } from "#dms-core/app/entries/utils/previewFrame";
import { onlyColorMode } from "#dms-ui/app/entries/utils/colorModes";
import { isStudioPath } from "#dms-ui/app/entries/utils/studioPath";

const hotPlatformDesign = shallowRef(design);
if (import.meta.hot) {
  import.meta.hot.accept(
    "virtual:dms-design",
    (updated?: Record<string, typeof design>) => {
      if (updated?.default) hotPlatformDesign.value = updated.default;
    },
  );
}

/**
 * The color mode the live dashboard is fixed in, or undefined while it follows
 * the user's choice: the only mode the platform design system supports, on a
 * route the live dashboard owns. The Studio and a `/dms-preview` frame draw a
 * mockup under the mockup's own design system and keep their own scheme, so
 * the platform's modes do not reach them.
 */
export const useForcedColorMode = (): ComputedRef<ColorMode | undefined> => {
  const route = useDmsRoute();
  return computed(() =>
    isStudioPath(route.path) || isPreviewPath(route.path)
      ? undefined
      : onlyColorMode(hotPlatformDesign.value.colorModes),
  );
};

/**
 * Why the color mode cannot be chosen, in the user's language: the design
 * system supports only the forced mode. Undefined while the user can choose.
 */
export const useForcedColorModeReason = (): ComputedRef<string | undefined> => {
  const forced = useForcedColorMode();
  const { t } = useI18n();
  return computed(() =>
    forced.value === undefined
      ? undefined
      : t(`page.settings.appearance.mode_fixed_${forced.value}`),
  );
};
