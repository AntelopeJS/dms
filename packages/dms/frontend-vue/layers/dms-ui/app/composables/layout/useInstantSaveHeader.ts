import { h } from "vue";
import type { SaveStatusState } from "#dms-ui/app/components/save-bar/SaveStatus.vue";
import { usePageHeaderActions } from "./usePageHeaderActions";
import { publicComponent } from "../../build/registry/publicComponent";

const STATE_PRIORITY: readonly SaveStatusState[] = ["saving", "error", "saved"];

/**
 * Folds the per-control save states of a page into the one state its header
 * pill shows: saving while any control writes, error while any failed, saved
 * while any just did.
 */
export const combineSaveStates = (
  states: Iterable<SaveStatusState | undefined>,
): SaveStatusState => {
  const present = new Set(states);
  return STATE_PRIORITY.find((state) => present.has(state)) ?? "idle";
};

/**
 * Puts the "Saved instantly" pill in the page header. Every page (or section
 * owning the page) whose changes save on their own, with no save bar, calls
 * it, so the pill reads and looks the same everywhere. A page with a save bar
 * never does.
 *
 * @param state Optional save activity, for the pill's "just saved" flash
 */
export const useInstantSaveHeader = (state?: () => SaveStatusState): void => {
  usePageHeaderActions(() =>
    h(publicComponent("DmsInstantSaveBadge"), { state: state?.() ?? "idle" }),
  );
};
