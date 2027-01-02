import type { PreviewRect } from "./blockPreviewMessages";

/**
 * The part of a canvas's viewport nothing floats over, in CSS pixels, which
 * a fit shows what it fits in: from (`x`, `y`), the viewport's top left
 * corner when left out.
 */
export interface ViewportRoom {
  x?: number;
  y?: number;
  width: number;
  height: number;
}

/** Marks what floats over a canvas, as the toolbar does: a fit shows what it fits clear of it. Its value is `corner` on a box in a corner, which a fit leaves beside what it fits when there is room. */
export const CANVAS_COVER_ATTRIBUTE = "data-dms-canvas-cover";

/** A box floating over a canvas, in its viewport's pixels. */
export interface CanvasCover extends PreviewRect {
  /** Whether it sits in a corner, where a fit can leave it beside what it shows. */
  isCorner?: boolean;
}

const SIDES = ["top", "right", "bottom", "left"] as const;
type Side = (typeof SIDES)[number];

/**
 * The room a viewport of `size` keeps clear of `covers`, the boxes floating
 * over it in its own pixels: each cover takes the strip along the edge it
 * leaves least room from, a toolbar at the bottom the strip under its top.
 */
export function roomOf(
  size: { width: number; height: number },
  covers: readonly PreviewRect[],
): ViewportRoom {
  const taken: Record<Side, number> = { top: 0, right: 0, bottom: 0, left: 0 };
  for (const cover of covers) {
    const isOver =
      cover.width > 0 &&
      cover.height > 0 &&
      cover.x < size.width &&
      cover.x + cover.width > 0 &&
      cover.y < size.height &&
      cover.y + cover.height > 0;
    if (!isOver) continue;
    const strips: Record<Side, number> = {
      top: cover.y + cover.height,
      right: size.width - cover.x,
      bottom: size.height - cover.y,
      left: cover.x + cover.width,
    };
    const edge = SIDES.reduce<Side>(
      (least, side) => (strips[side] < strips[least] ? side : least),
      "top",
    );
    taken[edge] = Math.max(taken[edge], strips[edge]);
  }
  return {
    x: taken.left,
    y: taken.top,
    width: Math.max(0, size.width - taken.left - taken.right),
    height: Math.max(0, size.height - taken.top - taken.bottom),
  };
}

/** The boxes marked {@link CANVAS_COVER_ATTRIBUTE} in the document, measured now in the pixels of `viewport`: a hidden one has no size, and one beside the viewport floats over none of it. */
export function canvasCovers(viewport: Element): CanvasCover[] {
  const box = viewport.getBoundingClientRect();
  return [...document.querySelectorAll(`[${CANVAS_COVER_ATTRIBUTE}]`)].map(
    (cover) => {
      const rect = cover.getBoundingClientRect();
      return {
        x: rect.left - box.left,
        y: rect.top - box.top,
        width: rect.width,
        height: rect.height,
        isCorner: cover.getAttribute(CANVAS_COVER_ATTRIBUTE) === "corner",
      };
    },
  );
}
