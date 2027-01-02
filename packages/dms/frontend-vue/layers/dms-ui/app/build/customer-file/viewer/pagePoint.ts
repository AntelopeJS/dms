import { OVERVIEW_FRAME_WIDTH } from "../../utils/mockupOverview";
import type { CustomerComment } from "../customerComments";

/** The elements that draw a page, each naming its page: the page open, a page of the diagram, a state in its tray, and a step of a flow. */
const SURFACE =
  "[data-sheet], .cf-frame[data-page], .cf-state-page[data-page], .cf-step[data-page]";

/** The page drawn under `target`, and where it is drawn on the screen; none off every page. */
export function surfaceUnder(
  target: EventTarget | null,
): { page: string; box: DOMRect } | undefined {
  const surface = target instanceof Element ? target.closest(SURFACE) : null;
  const page =
    surface?.getAttribute("data-sheet") ?? surface?.getAttribute("data-page");
  const box = surface?.getBoundingClientRect();
  return page && box?.width && box.height ? { page, box } : undefined;
}

/** A point of a page, in the pixels of the page drawn at the desktop width, from its top left corner, as a comment holds it. */
export type PagePoint = Pick<CustomerComment, "page" | "x" | "y">;

/**
 * The point of the page under a click, as a comment pinned there holds it:
 * in the pixels of the page drawn at the desktop width, `heightOf` it tall,
 * whatever size and shape its box is drawn at, as the page open measures it
 * and its pins are drawn. None off every page.
 */
export function commentPointAt(
  event: Pick<MouseEvent, "target" | "clientX" | "clientY">,
  heightOf: (page: string) => number,
): PagePoint | undefined {
  const surface = surfaceUnder(event.target);
  if (!surface) return undefined;
  const { page, box } = surface;
  const left = event.clientX - box.left;
  const top = event.clientY - box.top;
  if (left < 0 || left > box.width || top < 0 || top > box.height) {
    return undefined;
  }
  return {
    page,
    x: Math.round((left / box.width) * OVERVIEW_FRAME_WIDTH),
    y: Math.round((top / box.height) * heightOf(page)),
  };
}
