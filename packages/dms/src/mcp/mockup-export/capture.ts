import { loadWorkspace, ownerAccount, Sessions } from "../page-verify";
import { launchBrowser } from "../page-verify/browser";
import { drawnPreview } from "../page-verify/mockup";
import type {
  BrowserContext,
  Page,
  PdfOptions,
} from "../page-verify/playwright";
import type { ScreenShots } from "./document";

/** Wide enough that the viewer draws the 1280 px desktop frame unscaled beside its panels. */
const VIEWPORT = { width: 2400, height: 1000 };
const DEVICE_SCALE = 2;
/** The frame the viewer draws the page in, its sidebar and header included. */
const FRAME_SELECTOR = "[data-dms-mockup-canvas] iframe";
/** Hides what the viewer draws over the frame: the edit overlay, the pins and the comment bar. */
const HIDE_OVERLAYS = `${FRAME_SELECTOR} ~ *, [data-dms-mockup-canvas] ~ * { visibility: hidden !important; }`;
/** Room left below a frame taller than the window once the window grows to show it whole. */
const BOTTOM_MARGIN_PX = 80;
/** How long the frame takes to settle at a new window height. */
const SETTLE_MS = 500;
/** How long the viewer may take to draw the frame of a page with no block. */
const EMPTY_FRAME_TIMEOUT_MS = 10_000;

/** What a capture draws: the mockup, its pages, and the tenant SaaS mode shows. */
export interface CaptureRequest {
  name: string;
  /** The pages to draw, and for each whether its tree holds a block the frame waits for. */
  pages: readonly { id: string; hasBlocks: boolean }[];
  saasTenant?: string;
  /** The dashboard origin, such as `http://localhost:3001`. */
  origin: string;
}

function viewerUrl(request: CaptureRequest, pageId: string): string {
  const url = new URL("/mockup", request.origin);
  url.searchParams.set("name", request.name);
  url.searchParams.set("page", pageId);
  url.searchParams.set("width", "desktop");
  url.searchParams.set("data", "sample");
  if (request.saasTenant !== undefined) {
    url.searchParams.set("tenancy", "saas");
    url.searchParams.set("tenant", request.saasTenant);
  }
  return url.href;
}

/** Waits until the viewer draws its frame, its blocks too when the page has any; false when it does not in time. */
async function frameDrawn(page: Page, hasBlocks: boolean): Promise<boolean> {
  if (hasBlocks) return (await drawnPreview(page)) !== undefined;
  const deadline = Date.now() + EMPTY_FRAME_TIMEOUT_MS;
  while ((await page.locator(FRAME_SELECTOR).count()) === 0) {
    if (Date.now() > deadline) return false;
    await page.waitForTimeout(SETTLE_MS);
  }
  await page.waitForTimeout(SETTLE_MS * 2);
  return true;
}

async function capturePage(
  context: BrowserContext,
  request: CaptureRequest,
  target: CaptureRequest["pages"][number],
): Promise<Buffer | undefined> {
  const page = await context.newPage();
  try {
    await page.setViewportSize(VIEWPORT);
    await page.goto(viewerUrl(request, target.id), { waitUntil: "load" });
    if (!(await frameDrawn(page, target.hasBlocks))) return undefined;
    const frame = page.locator(FRAME_SELECTOR).first();
    const bottom = await frame.evaluateAll(
      (elements) => elements[0]?.getBoundingClientRect().bottom ?? 0,
    );
    if (bottom > VIEWPORT.height) {
      await page.setViewportSize({
        width: VIEWPORT.width,
        height: Math.ceil(bottom + BOTTOM_MARGIN_PX),
      });
      await page.waitForTimeout(SETTLE_MS);
    }
    return await frame.screenshot({ type: "png", style: HIDE_OVERLAYS });
  } catch {
    return undefined;
  } finally {
    await page.close();
  }
}

/** How a capture reports its progress, and what stops it. */
export interface CaptureControl {
  /** Called after each page, with the number of pages drawn so far. */
  onDrawn: (drawn: number) => void;
  /** Stops the capture before its next page when it aborts. */
  signal: AbortSignal;
}

/**
 * Draws each page of the mockup in the dashboard's `/mockup` viewer, signed
 * in as the platform owner in the headless Chromium `page_verify` drives,
 * and takes a PNG of its frame: the page with the dashboard's sidebar and
 * header, as the viewer shows it on sample data. Then prints `html` to a PDF
 * in the same browser. A page the viewer does not draw in time, or that
 * fails to load, has no PNG. Reports each page through `control.onDrawn`,
 * and rejects once `control.signal` aborts.
 */
export async function captureAndPrint(
  request: CaptureRequest,
  print: (shots: ScreenShots) => { html: string; pdf: PdfOptions },
  control: CaptureControl,
): Promise<Buffer> {
  const workspace = await loadWorkspace();
  const browser = await launchBrowser();
  const sessions = new Sessions(browser, request.origin, {
    locale: "en-US",
    colorScheme: "light",
    deviceScaleFactor: DEVICE_SCALE,
  });
  try {
    const context = await sessions.contextFor(ownerAccount(workspace), {
      submit: false,
      writes: [],
    });
    const shots = new Map<string, Buffer>();
    for (const [index, target] of request.pages.entries()) {
      control.signal.throwIfAborted();
      const shot = await capturePage(context, request, target);
      if (shot) shots.set(target.id, shot);
      control.onDrawn(index + 1);
    }
    control.signal.throwIfAborted();
    const printed = print(shots);
    const sheet = await context.newPage();
    try {
      await sheet.setContent(printed.html, { waitUntil: "load" });
      return await sheet.pdf(printed.pdf);
    } finally {
      await sheet.close();
    }
  } finally {
    await browser.close();
    await sessions.close();
  }
}
