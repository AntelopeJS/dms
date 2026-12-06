import { computed } from "vue";
import { captureKey, otherScheme } from "../../utils/mockupCaptures";
import { readsRealData } from "../../utils/mockupRealData";
import { currentSketchScheme, type SketchScheme } from "../../utils/sketch";
import type { OverviewCaptureOptions } from "./useOverviewCaptures";

/**
 * The key each page's capture is current for: in the scheme the dashboard is
 * in, which a switch makes the other's, and, for the pages whose key differs
 * between the two, in the other scheme. A page that names its own theme draws
 * the same in both, so it has no key of the other scheme.
 */
export function useCaptureKeys(options: OverviewCaptureOptions) {
  const { locale } = useI18n();
  const scheme = computed(currentSketchScheme);
  function keysIn(inScheme: SketchScheme) {
    return new Map(
      options.pages.value.map((page) => [
        page.id,
        captureKey(
          page,
          readsRealData(page, options.dataMode.value),
          locale.value,
          inScheme,
          options.sidebars.value.get(page.id),
        ),
      ]),
    );
  }
  const keys = computed(() => keysIn(scheme.value));
  const otherKeys = computed(() => {
    const own = keys.value;
    return new Map(
      [...keysIn(otherScheme(scheme.value))].filter(
        ([page, key]) => key !== own.get(page),
      ),
    );
  });
  return { scheme, keys, otherKeys };
}
