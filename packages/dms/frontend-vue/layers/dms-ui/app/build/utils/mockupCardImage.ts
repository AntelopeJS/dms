import type { MockupSummary } from "./mockup";
import type { SketchScheme } from "./sketch";

/**
 * Where a card's image stands for the dashboard's scheme and locale: `fresh`
 * is current (or the mockup has no page to draw), `stale` is out of date and
 * waits its turn to be redrawn, `drawing` is being redrawn now, and `failed`
 * is a redraw that did not give a current image this session, which the card
 * shows as no image.
 */
export type CardImageState = "fresh" | "stale" | "drawing" | "failed";

/**
 * Whether the image of `mockup` for `scheme` is out of date for a dashboard
 * in `locale`: the mockup has pages, and that scheme's image is missing, the
 * server judges it not current, or it was drawn in another locale, which the
 * server cannot judge since it does not know the dashboard's.
 */
export function isCardImageStale(
  mockup: Pick<MockupSummary, "pages" | "captures">,
  scheme: SketchScheme,
  locale: string,
): boolean {
  if (mockup.pages === 0) return false;
  const image = mockup.captures[scheme];
  return image === undefined || !image.isCurrent || image.locale !== locale;
}
