import { computed } from "vue";
import {
  designedCaptureKey,
  otherScheme,
  pageDrawingDigest,
} from "../../utils/mockupCaptures";
import type { SketchScheme } from "../../utils/sketch";
import type { OverviewCaptureOptions } from "./useOverviewCaptures";

/**
 * The key each page's capture is current for: in the canvas's scheme, which a
 * switch makes the other's, and, for the pages whose key differs
 * between the two, in the other scheme. A page that names its own theme draws
 * the same in both, so it has no key of the other scheme. No page has a key
 * until the design is read. Each page is digested again only when it, the
 * language, its sidebar or the scheme changes, so a design being tried keys
 * every page from its digest alone.
 */
export function useCaptureKeys(options: OverviewCaptureOptions) {
  const { locale } = useI18n();
  const { scheme } = options;
  function digestsIn(inScheme: SketchScheme): Map<string, string> {
    return new Map(
      options.pages.value.map((page) => [
        page.id,
        pageDrawingDigest(
          page,
          locale.value,
          inScheme,
          options.sidebars.value.get(page.id),
          options.design.value?.fixedScheme,
        ),
      ]),
    );
  }
  function keysOf(digests: ReadonlyMap<string, string>): Map<string, string> {
    const design = options.design.value;
    if (!design) return new Map();
    const drawn = {
      fingerprint: design.fingerprint,
      variables: options.variables.value,
    };
    return new Map(
      [...digests].map(([page, digest]) => [
        page,
        designedCaptureKey(digest, drawn),
      ]),
    );
  }
  const digests = computed(() => digestsIn(scheme.value));
  const otherDigests = computed(() => digestsIn(otherScheme(scheme.value)));
  const keys = computed(() => keysOf(digests.value));
  const otherKeys = computed(() => {
    const own = keys.value;
    return new Map(
      [...keysOf(otherDigests.value)].filter(
        ([page, key]) => key !== own.get(page),
      ),
    );
  });
  return { scheme, keys, otherKeys, locale };
}
