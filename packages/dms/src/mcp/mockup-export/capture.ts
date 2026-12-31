import { loadWorkspace, ownerAccount, Sessions } from "../page-verify";
import { launchBrowser } from "../page-verify/browser";
import type {
  BrowserContext,
  Page,
  PdfOptions,
} from "../page-verify/playwright";
import {
  frameDrawn,
  shootFrame,
  shortPageWindow,
  studioUrl,
  type WindowSize,
} from "../page-verify/studio-frame";
import type { ScreenShots } from "./document";

/** Wide enough that the viewer draws the 1280 px desktop frame unscaled beside its panels. */
const VIEWPORT = { width: 2400, height: 1000 };
/** How high the picture of a short page is, as the Overview and the Flows tab draw it, in the customer file and the PDF alike. */
const SHORT_PAGE_HEIGHT = 800;
const DEVICE_SCALE = 2;
const BLANK = [
  "[data-dms-preview-section-new]",
  "[data-dms-preview-section-add-page]",
  "[data-dms-preview-section-menu]",
  "[data-dms-user-menu]",
];

/** What a capture draws: the mockup, its pages, and the tenant SaaS mode shows. */
export interface CaptureRequest {
  name: string;
  /** The pages to draw, each by the id its PNG is kept under, whether its tree holds a block the frame waits for, and the page and state it is when it is a state. */
  pages: readonly {
    id: string;
    hasBlocks: boolean;
    state?: { page: string; name: string };
  }[];
  saasTenant?: string;
  /** The dashboard origin, such as `http://localhost:3001`. */
  origin: string;
  /** The i18n keys (`$…`) the dashboard is asked to translate. */
  keys?: readonly string[];
}

/**
 * Adds to `words` what the dashboard drawn in `page` reads for each of `keys`;
 * a key it has no text for is left out.
 */
async function readKeys(
  page: Page,
  keys: readonly string[],
  words: Map<string, string>,
): Promise<void> {
  const read = await page.evaluate((asked: readonly string[]) => {
    type Root = Element & {
      __vue_app__: {
        config: { globalProperties: { $i18n: { t(key: string): string } } };
      };
    };
    const root = [...document.querySelectorAll("body *")].find(
      (element): element is Root => "__vue_app__" in element,
    );
    const i18n = root?.__vue_app__.config.globalProperties.$i18n;
    return asked.map((key) => i18n?.t(key.slice(1)));
  }, keys);
  for (const [index, key] of keys.entries()) {
    const text = read[index];
    if (text !== undefined && text !== key.slice(1)) words.set(key, text);
  }
}

/** The window the pages are drawn in, fitted once a short page showed how high its canvas must be. */
interface DrawingWindow {
  size: WindowSize;
  isFitted: boolean;
}

async function capturePage(
  context: BrowserContext,
  request: CaptureRequest,
  target: CaptureRequest["pages"][number],
  words: Map<string, string>,
  window: DrawingWindow,
): Promise<Buffer | undefined> {
  const page = await context.newPage();
  try {
    await page.setViewportSize(window.size);
    await page.goto(
      studioUrl({
        name: request.name,
        page: target.state?.page ?? target.id,
        ...(target.state && { state: target.state.name }),
        origin: request.origin,
        ...(request.saasTenant !== undefined && { tenant: request.saasTenant }),
      }),
      { waitUntil: "load" },
    );
    if (!(await frameDrawn(page, target.hasBlocks))) return undefined;
    if (request.keys?.length && words.size === 0) {
      await readKeys(page, request.keys, words);
    }
    if (!window.isFitted) {
      const fitted = await shortPageWindow(
        page,
        window.size,
        SHORT_PAGE_HEIGHT,
      );
      if (fitted) Object.assign(window, { size: fitted, isFitted: true });
    }
    return await shootFrame(page, window.size, { blank: BLANK });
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
 * header, as the viewer shows it on sample data. Then answers what `use`
 * makes of the PNGs in the same browser. A page the viewer does not draw in
 * time, or that fails to load, has no PNG. `use` also gets what the first
 * drawn page reads for `request.keys`. Reports each page through
 * `control.onDrawn`, and rejects once `control.signal` aborts.
 */
export async function captureScreens<Result>(
  request: CaptureRequest,
  control: CaptureControl,
  use: (
    shots: ScreenShots,
    context: BrowserContext,
    words: ReadonlyMap<string, string>,
  ) => Promise<Result>,
): Promise<Result> {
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
    const words = new Map<string, string>();
    const window: DrawingWindow = { size: VIEWPORT, isFitted: false };
    for (const [index, target] of request.pages.entries()) {
      control.signal.throwIfAborted();
      const shot = await capturePage(context, request, target, words, window);
      if (shot) shots.set(target.id, shot);
      control.onDrawn(index + 1);
    }
    control.signal.throwIfAborted();
    return await use(shots, context, words);
  } finally {
    await browser.close();
    await sessions.close();
  }
}

/** Prints `html` to a PDF in a page of `context`. */
export async function printSheet(
  context: BrowserContext,
  { html, pdf }: { html: string; pdf: PdfOptions },
): Promise<Buffer> {
  const sheet = await context.newPage();
  try {
    await sheet.setContent(html, { waitUntil: "load" });
    return await sheet.pdf(pdf);
  } finally {
    await sheet.close();
  }
}
