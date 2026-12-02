import type { PreviewRect } from "./blockPreviewMessages";

/** A row or a figure of an atom card, where it sits in its card's body, and whether a change reaches it. */
export interface ReachUnit {
  rect: PreviewRect;
  isReached: boolean;
}

/** An instance a change reaches inside a molecule or an organism, where it sits in its card's body, with its own corners. */
export interface ReachPad extends PreviewRect {
  /** Its computed `border-radius`, so the tint around it follows its shape. */
  radius: string;
}

/**
 * What a hovered "Apply to" choice would change in one card, drawn as a tint
 * of the editor's accent and never as a ring: the whole body when it reaches
 * every row or figure, else one band per run of them, and a pad around each
 * instance of a molecule or an organism.
 */
export type CardReach =
  | { kind: "card" }
  | { kind: "bands"; bands: readonly PreviewRect[] }
  | { kind: "pads"; pads: readonly ReachPad[] };

/** How far apart two edges may be and still be one: a layout of rem at a density rounds. */
const SAME_PX = 1;

/** The most room between two lines of figures one band bridges: a grid's gap. */
const LINE_GAP_PX = 8;

const isSame = (a: number, b: number): boolean => Math.abs(a - b) <= SAME_PX;

/** Whether `next` continues `band` on its line: the same top and height, to its right. */
const continuesLine = (band: PreviewRect, next: PreviewRect): boolean =>
  isSame(band.y, next.y) &&
  isSame(band.height, next.height) &&
  next.x >= band.x + band.width - SAME_PX;

/** Whether `next` continues `band` downwards: the same span, under it across at most a grid's gap. */
const continuesColumn = (band: PreviewRect, next: PreviewRect): boolean => {
  const gap = next.y - (band.y + band.height);
  return (
    isSame(band.x, next.x) &&
    isSame(band.width, next.width) &&
    gap >= -SAME_PX &&
    gap <= LINE_GAP_PX
  );
};

/**
 * What a change reaches in an atom card, from its rows or figures in their
 * order: the card itself when it reaches all of them, else each run of
 * neighbours reached one after the other as a single band, across the gap
 * between them, so two reached rows draw one tint with no seam.
 */
export function unitReach(units: readonly ReachUnit[]): CardReach | undefined {
  const reached = units.filter((unit) => unit.isReached);
  if (!reached.length) return undefined;
  if (reached.length === units.length) return { kind: "card" };
  const bands: PreviewRect[] = [];
  let isRunning = false;
  for (const { rect, isReached } of units) {
    const band = bands.at(-1);
    if (!isReached) {
      isRunning = false;
      continue;
    }
    if (isRunning && band && continuesLine(band, rect)) {
      band.width = rect.x + rect.width - band.x;
    } else if (isRunning && band && continuesColumn(band, rect)) {
      band.height = rect.y + rect.height - band.y;
    } else {
      bands.push({ ...rect });
    }
    isRunning = true;
  }
  return { kind: "bands", bands };
}
