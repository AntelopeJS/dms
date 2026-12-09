import type { Ref } from "vue";
import type { MockupPanels } from "./useMockupPanels";

interface InspectorRevealOptions {
  panels: MockupPanels;
  history: { isOpen: Readonly<Ref<boolean>>; close: () => void };
  health: { isOpen: Ref<boolean> };
}

/**
 * What shows the Inspector in the right drawer, unfolded and in place of the
 * history or Health, as a double-click on a block does: true when it did not
 * show, so the page is laid out again.
 */
export function inspectorReveal(
  options: InspectorRevealOptions,
): () => boolean {
  const { panels, history, health } = options;
  return () => {
    const wasShown =
      !panels.layouts.right.collapsed.value &&
      !history.isOpen.value &&
      !health.isOpen.value;
    if (history.isOpen.value) history.close();
    health.isOpen.value = false;
    panels.reveal("right");
    return !wasShown;
  };
}
