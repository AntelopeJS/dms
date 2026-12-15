import { loadWorkspace, ownerAccount, Sessions } from "../page-verify";
import { launchBrowser } from "../page-verify/browser";
import type { BrowserContext, PdfOptions } from "../page-verify/playwright";
import { frameDrawn, shootFrame, studioUrl } from "../page-verify/studio-frame";
import type { ScreenShots } from "./document";

/** Wide enough that the viewer draws the 1280 px desktop frame unscaled beside its panels. */
const VIEWPORT = { width: 2400, height: 1000 };
const DEVICE_SCALE = 2;

/** What a capture draws: the mockup, its pages, and the tenant SaaS mode shows. */
export interface CaptureRequest {
  name: string;
  /** The pages to draw, and for each whether its tree holds a block the frame waits for. */
  pages: readonly { id: string; hasBlocks: boolean }[];
  saasTenant?: string;
  /** The dashboard origin, such as `http://localhost:3001`. */
  origin: string;
}

async function capturePage(
  context: BrowserContext,
  request: CaptureRequest,
  target: CaptureRequest["pages"][number],
): Promise<Buffer | undefined> {
  const page = await context.newPage();
  try {
    await page.setViewportSize(VIEWPORT);
    await page.goto(
      studioUrl({
        name: request.name,
        page: target.id,
        origin: request.origin,
        ...(request.saasTenant !== undefined && { tenant: request.saasTenant }),
      }),
      { waitUntil: "load" },
    );
    if (!(await frameDrawn(page, target.hasBlocks))) return undefined;
    return await shootFrame(page, VIEWPORT);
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
 * Draws each page of the mockup in the dashboard's `/studio` viewer, signed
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
