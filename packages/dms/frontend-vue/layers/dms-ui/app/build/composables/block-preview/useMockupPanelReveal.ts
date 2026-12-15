import type { MockupPanels } from "./useMockupPanels";

interface InspectorRevealOptions {
  panels: MockupPanels;
}

/**
 * What shows the Inspector in the right drawer, unfolded, as a double-click on
 * a block does: true when it was folded, so the page is laid out again.
 */
export function inspectorReveal(
  options: InspectorRevealOptions,
): () => boolean {
  const { panels } = options;
  return () => {
    const wasShown = !panels.layouts.right.collapsed.value;
    panels.reveal("right");
    return !wasShown;
  };
}
