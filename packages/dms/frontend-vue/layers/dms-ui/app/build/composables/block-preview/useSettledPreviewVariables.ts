import { watchDebounced } from "@vueuse/core";
import { computed, shallowRef, watch } from "vue";
import type { PreviewVariables } from "../../utils/blockPreviewMessages";
import type { WorkbenchDesign } from "./useWorkbenchDesign";

/**
 * How long the previews wait for a change being made to settle before they
 * are posted its variables, and the longest they wait during a drag: each
 * post draws every live frame again and re-keys the Overview's captures.
 */
export const PREVIEW_POST_DEBOUNCE_MS = 60;
export const PREVIEW_POST_MAX_WAIT_MS = 150;

/** The variables the previews draw `design` with, once a change of it settles, and whether the design was read. */
export function useSettledPreviewVariables(design: WorkbenchDesign["design"]) {
  const previewVariables = shallowRef<PreviewVariables>({});
  const isDesignRead = computed(() => design.status.value !== "loading");
  watch(isDesignRead, () => {
    previewVariables.value = design.previewVariables.value;
  });
  watchDebounced(
    design.previewVariables,
    (variables) => {
      if (
        JSON.stringify(variables) !== JSON.stringify(previewVariables.value)
      ) {
        previewVariables.value = variables;
      }
    },
    { debounce: PREVIEW_POST_DEBOUNCE_MS, maxWait: PREVIEW_POST_MAX_WAIT_MS },
  );
  return { previewVariables, isDesignRead };
}
