import { watch, type Ref } from "vue";
import type { MockupPanels } from "./useMockupPanels";

interface PanelRevealOptions {
  panels: MockupPanels;
  selection: Ref<string | undefined>;
}

/**
 * A change of selection opens the Inspector, as does a pick in the Edit
 * panel.
 */
export function useMockupPanelReveal(options: PanelRevealOptions): void {
  const { panels, selection } = options;
  watch(selection, (pointer) => {
    if (pointer !== undefined) panels.reveal("right");
  });
}
