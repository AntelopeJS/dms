import { mockupViewerPath } from "../../mockup";
import { drawnPreview } from "./mockup";
import type { Page } from "./playwright";

/** The canvas of the `/studio` viewer's page view. */
const CANVAS_SELECTOR = "[data-dms-mockup-canvas]";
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
/** The frame once the viewer has its acknowledgment that it drew the page open. */
const ACKNOWLEDGED_FRAME =
  "[data-dms-mockup-canvas] [data-dms-mockup-acknowledged] > iframe";
/** How long the viewer may take to show the page drawn in its frame. */
const FRAME_TIMEOUT_MS = 30_000;
const POLL_MS = 250;
const NO_BOX = { x: 0, y: 0, width: 0, height: 0 };

/** What the viewer is asked to draw: a page of a mockup, at the desktop width, on sample data. */
export interface StudioView {
  name: string;
  page: string;
  /** The state of the page drawn, when not the page itself. */
  state?: string;
  /** The tenant SaaS mode shows. */
  tenant?: string;
  /** The number of the version the viewer draws, as it was; the spec as it is when absent. */
  version?: number;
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
  if (view.version !== undefined) {
    url.searchParams.set("version", String(view.version));
  }
  return url.href;
}

/** The stage of the viewer's page view, which holds the acknowledgment of the page open. */
const STAGE_SELECTOR = "[data-dms-mockup-canvas] [data-dms-mockup-activation]";
const ACKNOWLEDGED_ATTRIBUTE = "data-dms-mockup-acknowledged";
/** The state the viewer gives each entry of its history, which back and forward return to without loading the Studio again (`useMockupRoutePage`). */
const VIEWER_ENTRY_STATE = { dmsMockupViewer: true };
/** How long the viewer may take to start drawing the page a switch opens. */
const SWITCH_TIMEOUT_MS = 3_000;

/**
 * Opens `view` in the viewer `page` shows, as the browser's back and forward
 * do, so the Studio and its frame are not loaded again: about a tenth of the
 * work of loading the viewer anew. True once the viewer started drawing it,
 * its frame no longer acknowledged; false when it did not within
 * {@link SWITCH_TIMEOUT_MS}, which it never does for the page already open,
 * whose state alone changed. Wait for {@link frameDrawn} next.
 */
export async function switchStudioView(
  page: Page,
  view: StudioView,
): Promise<boolean> {
  return page.evaluate(
    ({ href, stage, acknowledged, entry, timeout }) => {
      const element = document.querySelector(stage);
      if (element?.hasAttribute(acknowledged) !== true) return false;
      const rendering = new Promise<boolean>((resolve) => {
        const observer = new MutationObserver(() => {
          if (element.hasAttribute(acknowledged)) return;
          observer.disconnect();
          resolve(true);
        });
        observer.observe(element, { attributeFilter: [acknowledged] });
        setTimeout(() => {
          observer.disconnect();
          resolve(false);
        }, timeout);
      });
      window.history.pushState(entry, "", href);
      window.dispatchEvent(new PopStateEvent("popstate", { state: entry }));
      return rendering;
    },
    {
      href: studioUrl(view),
      stage: STAGE_SELECTOR,
      acknowledged: ACKNOWLEDGED_ATTRIBUTE,
      entry: VIEWER_ENTRY_STATE,
      timeout: SWITCH_TIMEOUT_MS,
    },
  );
}

/** Whether the frame of the page view shows the page: the frame acknowledged it drawn, and the frame has faded in over the canvas. */
function isShown(page: Page): Promise<boolean> {
  return page
    .locator(ACKNOWLEDGED_FRAME)
    .evaluateAll((frames) =>
      frames.some(
        (frame) =>
          frame.ownerDocument.defaultView?.getComputedStyle(frame).opacity ===
          "1",
      ),
    );
}

/**
 * Waits until the viewer shows its frame with the page drawn in it, its
 * blocks settled too when the page has any; false when it does not within
 * {@link FRAME_TIMEOUT_MS}. Until the frame acknowledges the page drawn, the
 * viewer keeps it transparent over the empty canvas.
 */
export async function frameDrawn(
  page: Page,
  hasBlocks: boolean,
): Promise<boolean> {
  for (let waited = 0; !(await isShown(page)); waited += POLL_MS) {
    if (waited >= FRAME_TIMEOUT_MS) return false;
    await page.waitForTimeout(POLL_MS);
  }
  return !hasBlocks || (await drawnPreview(page)) !== undefined;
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

/** How high the viewer's canvas shows its content, padding left out: the height it stretches a short page's frame to. */
function canvasHeight(page: Page): Promise<number> {
  return page.locator(CANVAS_SELECTOR).evaluateAll(([canvas]) => {
    if (canvas === undefined) return 0;
    const style = canvas.ownerDocument.defaultView?.getComputedStyle(canvas);
    const padding =
      Number.parseFloat(style?.paddingTop ?? "0") +
      Number.parseFloat(style?.paddingBottom ?? "0");
    return canvas.clientHeight - padding;
  });
}

/**
 * The window that draws a short page `height` pixels high, as the Overview
 * draws it, when the page in `page` is short: the viewer stretches a short
 * page to fill its canvas, so the window shrinks until the frame is that high.
 * Undefined, the window left as it was and untouched, while the page drawn is
 * taller than the canvas, since its own height then hides how high the
 * canvas is.
 */
export async function shortPageWindow(
  page: Page,
  size: WindowSize,
  height: number,
): Promise<WindowSize | undefined> {
  const frame = page.locator(FRAME_SELECTOR).first();
  const before = (await frame.boundingBox())?.height ?? 0;
  if (before <= height) return before === height ? size : undefined;
  if (before > (await canvasHeight(page))) return undefined;
  const fitted = {
    width: size.width,
    height: size.height - Math.round(before - height),
  };
  await page.setViewportSize(fitted);
  await page.waitForTimeout(SETTLE_MS);
  const after = (await frame.boundingBox())?.height ?? 0;
  if (Math.round(after) === height) return fitted;
  await page.setViewportSize(size);
  await page.waitForTimeout(SETTLE_MS);
  return undefined;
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
