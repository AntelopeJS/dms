import { useNow } from "@vueuse/core";
import { type ComputedRef, computed } from "vue";
import { formatElapsed } from "./formatElapsed";

const TICK_MS = 1000;

/**
 * "Updated 12 s ago" from the instant `at` gives (ms since the epoch), counted
 * every second once mounted; empty while `at` is `null`. The clock is the
 * browser's: render the label once mounted only.
 *
 * @internal
 */
export function useUpdatedLabel(at: () => number | null): ComputedRef<string> {
  const { t } = useI18n();
  const now = useNow({ interval: TICK_MS });
  return computed(() => {
    const instant = at();
    if (instant === null) return "";
    const { unit, count } = formatElapsed(now.value.getTime() - instant);
    return t(`dms.live.updated_${unit}`, { count }, count);
  });
}
