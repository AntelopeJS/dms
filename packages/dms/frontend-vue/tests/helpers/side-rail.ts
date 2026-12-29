import { vi } from "vitest";
import { SIDE_PANEL_ROOM_CLASS } from "../../layers/dms-ui/app/entries/composables/layout/sidePanelState";

/** Whether `element` sits in a surface of a frame that keeps the side panel's room free. */
export function isInSidePanelRoom(element: Element | null): boolean {
  for (let node = element; node; node = node.parentElement) {
    if (node.getAttribute("class")?.includes(SIDE_PANEL_ROOM_CLASS))
      return true;
  }
  return false;
}

/** The width the assistant gives its folded bar, in px. */
export const FOLD_RAIL_WIDTH = 40;

export interface FoldedRail {
  rail: HTMLElement;
  remove: () => void;
}

/**
 * Draws what a module draws as the entry to its panel: a bar fixed on the
 * right edge, mounted on `document.body` outside the side panel host.
 */
export function mountFoldedRail(): FoldedRail {
  const host = document.createElement("div");
  const rail = document.createElement("aside");
  rail.setAttribute("data-dms-side-rail", "");
  rail.innerHTML = '<button type="button">Assistant</button>';
  host.append(rail);
  document.body.append(host);
  vi.spyOn(rail, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, FOLD_RAIL_WIDTH, 600),
  );
  return { rail, remove: () => host.remove() };
}
