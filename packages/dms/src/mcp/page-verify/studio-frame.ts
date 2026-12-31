import { mockupViewerPath } from "../../mockup";
import { drawnPreview } from "./mockup";
import type { Page } from "./playwright";

/** The frame the `/studio` viewer draws the page in, its sidebar and header included. */
export const FRAME_SELECTOR = "[data-dms-mockup-canvas] iframe";
/** What the viewer draws over the frame: the edit overlay, the pins and the comment bar. */
const OVERLAYS = [`${FRAME_SELECTOR} ~ *`, "[data-dms-mockup-canvas] ~ *"];
const hidden = (selectors: readonly string[]) =>
  `${selectors.join(", ")} { visibility: hidden !important; }`;
/** Room left below a frame taller than the window once the window grows to show it whole. */
const BOTTOM_MARGIN_PX = 80;
/** How long the frame takes to settle at a new window height. */
const SETTLE_MS = 500;
/** How long the viewer may take to draw the frame of a page with no block. */
const EMPTY_FRAME_TIMEOUT_MS = 10_000;
const NO_BOX = { x: 0, y: 0, width: 0, height: 0 };

/** What the viewer is asked to draw: a page of a mockup, at the desktop width, on sample data. */
export interface StudioView {
  name: string;
  page: string;
  /** The state of the page drawn, when not the page itself. */
  state?: string;
  /** The tenant SaaS mode shows. */
  tenant?: string;
  /** The dashboard origin, such as `http://localhost:3001`. */
  origin: string;
}

/** The address of the viewer on `view`'s page. */
export function studioUrl(view: StudioView): string {
  const url = new URL(mockupViewerPath(view.name), view.origin);
  url.searchParams.set("page", view.page);
  if (view.state !== undefined) url.searchParams.set("state", view.state);
  url.searchParams.set("width", "desktop");
  url.searchParams.set("data", "sample");
  if (view.tenant !== undefined) url.searchParams.set("tenant", view.tenant);
  return url.href;
}

/** Waits until the viewer draws its frame, its blocks too when the page has any; false when it does not in time. */
export async function frameDrawn(
  page: Page,
  hasBlocks: boolean,
): Promise<boolean> {
  if (hasBlocks) return (await drawnPreview(page)) !== undefined;
  const deadline = Date.now() + EMPTY_FRAME_TIMEOUT_MS;
  while ((await page.locator(FRAME_SELECTOR).count()) === 0) {
    if (Date.now() > deadline) return false;
    await page.waitForTimeout(SETTLE_MS);
  }
  await page.waitForTimeout(SETTLE_MS * 2);
  return true;
}

/** The size of the window a frame is shown in. */
export interface WindowSize {
  width: number;
  height: number;
}

/** How a picture of the frame is taken. */
export interface FrameShot {
  /** The most pixels of a tall frame the picture holds. */
  maxHeight?: number;
  /** Selectors of what the picture leaves blank, inside the frame too. */
  blank?: readonly string[];
}

/**
 * A PNG of the viewer's frame, overlays hidden: the window first grows to
 * show the frame whole, or its first `maxHeight` pixels when it is taller.
 * Leave the frame undrawn out: wait for {@link frameDrawn} first.
 */
export async function shootFrame(
  page: Page,
  size: WindowSize,
  { maxHeight, blank = [] }: FrameShot = {},
): Promise<Buffer> {
  const style = hidden([...OVERLAYS, ...blank]);
  const frame = page.locator(FRAME_SELECTOR).first();
  const box = (await frame.boundingBox()) ?? NO_BOX;
  const shown = Math.min(box.height, maxHeight ?? box.height);
  const bottom = box.y + shown;
  if (bottom > size.height) {
    await page.setViewportSize({
      width: size.width,
      height: Math.ceil(bottom + BOTTOM_MARGIN_PX),
    });
    await page.waitForTimeout(SETTLE_MS);
  }
  if (shown < box.height) {
    return page.screenshot({
      type: "png",
      style,
      clip: { x: box.x, y: box.y, width: box.width, height: shown },
    });
  }
  return frame.screenshot({ type: "png", style });
}
