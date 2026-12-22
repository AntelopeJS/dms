import { useStorage } from "@vueuse/core";
import { computed, type WritableComputedRef } from "vue";
import {
  OVERVIEW_GROUPINGS,
  type OverviewGrouping,
} from "../../utils/mockupOverviewGrouping";

const STORAGE_KEY = "dms-mockup-overview-grouping";

/**
 * How the Overview groups the pages, kept in this browser for every mockup:
 * by category until another grouping is chosen, and while the kept one is
 * none this version knows. It is read once mounted, so the server render and
 * the hydrating browser draw the same Overview.
 */
export function useOverviewGrouping(): WritableComputedRef<OverviewGrouping> {
  const stored = useStorage<string>(STORAGE_KEY, "category", undefined, {
    initOnMounted: true,
    writeDefaults: false,
  });
  return computed({
    get: () =>
      OVERVIEW_GROUPINGS.find((grouping) => grouping === stored.value) ??
      "category",
    set: (grouping) => {
      stored.value = grouping;
    },
  });
}
