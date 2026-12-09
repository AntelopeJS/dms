import { computed } from "vue";
import { captureKey, otherScheme } from "../../utils/mockupCaptures";
import type { SketchScheme } from "../../utils/sketch";
import type { OverviewCaptureOptions } from "./useOverviewCaptures";

/**
 * The key each page's capture is current for: in the canvas's scheme, which a
 * switch makes the other's, and, for the pages whose key differs
 * between the two, in the other scheme. A page that names its own theme draws
 * the same in both, so it has no key of the other scheme. No page has a key
 * until the design is read.
 */
export function useCaptureKeys(options: OverviewCaptureOptions) {
  const { locale } = useI18n();
  const { scheme } = options;
  function keysIn(inScheme: SketchScheme): Map<string, string> {
    const design = options.design.value;
    if (!design) return new Map();
    const drawn = {
      fingerprint: design.fingerprint,
      variables: options.variables.value,
    };
    return new Map(
      options.pages.value.map((page) => [
        page.id,
        captureKey(
          page,
          locale.value,
          drawn,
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
