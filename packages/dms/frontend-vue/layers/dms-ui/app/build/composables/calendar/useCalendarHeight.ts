import { computed, inject } from "vue";
import { DMS_CONTAINER_KEY } from "../containers/context";
import { useBlockFillsHeight } from "../../../composables/layout/useBlockFillsHeight";
import { resolveCalendarHeight } from "./calendarShell";

/** The height of the block, from its `height` option and what its parent gives. */
export function useCalendarHeight(heightOption: () => string | undefined) {
  const fillsHeight = useBlockFillsHeight();
  const inContainer = Boolean(inject(DMS_CONTAINER_KEY, undefined));

  const height = computed(() =>
    resolveCalendarHeight(heightOption(), {
      fillsHeight: fillsHeight.value,
      inContainer,
    }),
  );
  const rootClass = computed(() => {
    if (!height.value.fill) return undefined;
    return inContainer ? "min-h-0 flex-1 h-full" : "min-h-0 flex-1";
  });
  const rootStyle = computed(() =>
    height.value.height ? { height: height.value.height } : undefined,
  );

  return { height, rootClass, rootStyle };
}
