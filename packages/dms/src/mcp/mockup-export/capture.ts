import { availableParallelism, totalmem } from "node:os";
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
  switchStudioView,
  type WindowSize,
} from "../page-verify/studio-frame";
import type { ScreenShots } from "./document";

/** Wide enough that the viewer draws the 1280 px desktop frame unscaled beside its panels. */
const VIEWPORT = { width: 2400, height: 1000 };
/** How high the picture of a short page is, as the Overview and the Flows tab draw it, in the customer file and the PDF alike. */
const SHORT_PAGE_HEIGHT = 800;
const DEVICE_SCALE = 2;
/** The most pages drawn at once, each in a tab of its own: every tab makes the user's own dev server render the Studio, on a laptop as often as not. */
const MAX_TABS = 4;
/** The memory of the machine each tab takes its share of: a tab of the Studio drawing a large mockup holds close to 1 GB. */
const MEMORY_PER_TAB = 4e9;
/** How many pages a tab opens in its viewer before it loads the viewer anew: the Studio's memory grows by about 12 MB with each page it opens. */
const SWITCHES_PER_LOAD = 25;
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
  /** The number of the version drawn, as it was; the spec as it is when absent. */
  version?: number;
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

/** The window the pages are drawn in, fitted once a short page showed how high its canvas must be. A tab opened at the window before it was fitted fits itself again. */
interface DrawingWindow {
  size: WindowSize;
  isFitted: boolean;
}

/** A tab of the capture: the browser page it draws in, the mockup page its viewer shows drawn, if any, and how many pages it opened since it last loaded the viewer. */
interface DrawingTab {
  page: Page;
  shown?: string;
  switched: number;
}

async function capturePage(
  tab: DrawingTab,
  request: CaptureRequest,
  target: CaptureRequest["pages"][number],
  words: Map<string, string>,
  window: DrawingWindow,
): Promise<Buffer | undefined> {
  const { page } = tab;
  const view = {
    name: request.name,
    page: target.state?.page ?? target.id,
    ...(target.state && { state: target.state.name }),
    origin: request.origin,
    ...(request.saasTenant !== undefined && { tenant: request.saasTenant }),
    ...(request.version !== undefined && { version: request.version }),
  };
  const shown = tab.shown;
  tab.shown = undefined;
  try {
    const opened = window.size;
    let size = opened;
    await page.setViewportSize(opened);
    const isSwitched =
      shown !== undefined &&
      shown !== view.page &&
      tab.switched < SWITCHES_PER_LOAD &&
      (await switchStudioView(page, view));
    tab.switched = isSwitched ? tab.switched + 1 : 0;
    if (!isSwitched) await page.goto(studioUrl(view), { waitUntil: "load" });
    if (!(await frameDrawn(page, target.hasBlocks))) return undefined;
    tab.shown = view.page;
    if (request.keys?.length && words.size === 0) {
      await readKeys(page, request.keys, words);
    }
    if (!window.isFitted || window.size !== opened) {
      const fitted = await shortPageWindow(page, opened, SHORT_PAGE_HEIGHT);
      if (fitted) {
        size = fitted;
        Object.assign(window, { size: fitted, isFitted: true });
      }
    }
    return await shootFrame(page, size, { blank: BLANK });
  } catch {
    tab.shown = undefined;
    return undefined;
  }
}

/** How a capture reports its progress, and what stops it. */
export interface CaptureControl {
  /** Called after each page, with the number of pages drawn so far. */
  onDrawn: (drawn: number) => void;
  /** Closes the browser, and so stops the capture, once it aborts. */
  signal: AbortSignal;
}

/** How many pages a capture draws at once: up to {@link MAX_TABS}, half the cores of the machine, which also runs the dev server that renders them, one tab per {@link MEMORY_PER_TAB} of its memory, and never more than there are pages. */
function tabsFor(pages: number): number {
  return Math.max(
    1,
    Math.min(
      MAX_TABS,
      Math.floor(availableParallelism() / 2),
      Math.floor(totalmem() / MEMORY_PER_TAB),
      pages,
    ),
  );
}

/** The browser a capture draws in, signed in as the platform owner. */
export interface CaptureBrowser {
  context: BrowserContext;
  /** Closes the browser and its session; a second call waits for the first. */
  close: () => Promise<void>;
}

/** Launches the headless Chromium `page_verify` drives, signed in to the dashboard at `origin` as the platform owner. */
async function ownerBrowser(origin: string): Promise<CaptureBrowser> {
  const workspace = await loadWorkspace();
  const browser = await launchBrowser();
  const sessions = new Sessions(browser, origin, {
    locale: "en-US",
    colorScheme: "light",
    deviceScaleFactor: DEVICE_SCALE,
    reducedMotion: "reduce",
  });
  let closing: Promise<void> | undefined;
  const close = () =>
    (closing ??= browser.close().finally(() => sessions.close()));
  try {
    const context = await sessions.contextFor(ownerAccount(workspace), {
      submit: false,
      writes: [],
    });
    return { context, close };
  } catch (error) {
    await close();
    throw error;
  }
}

/**
 * Draws each page of the mockup in the dashboard's `/studio` viewer, signed
 * in as the platform owner in the headless Chromium `page_verify` drives,
 * and takes a PNG of its frame: the page with the dashboard's sidebar and
 * header, as the viewer shows it on sample data. Draws several pages at once,
 * each in a tab of its own ({@link tabsFor}), with reduced motion, so a chart
 * a busy tab draws slowly is taken at its last frame. Then answers what `use` makes
 * of the PNGs, in page order, in the same browser. A page the viewer does not
 * draw in time, or that fails to load, has no PNG, and the others are drawn
 * still. `use` also gets what the first drawn page reads for `request.keys`.
 * Reports each page through `control.onDrawn`, and rejects once
 * `control.signal` aborts, which closes the browser at once. `open` gives the
 * browser, the platform owner's by default.
 */
export async function captureScreens<Result>(
  request: CaptureRequest,
  control: CaptureControl,
  use: (
    shots: ScreenShots,
    context: BrowserContext,
    words: ReadonlyMap<string, string>,
  ) => Promise<Result>,
  open: (origin: string) => Promise<CaptureBrowser> = ownerBrowser,
): Promise<Result> {
  control.signal.throwIfAborted();
  const { context, close } = await open(request.origin);
  const closeOnAbort = () => {
    close().catch(() => undefined);
  };
  control.signal.addEventListener("abort", closeOnAbort, { once: true });
  try {
    control.signal.throwIfAborted();
    const drawn: (Buffer | undefined)[] = [];
    const words = new Map<string, string>();
    const window: DrawingWindow = { size: VIEWPORT, isFitted: false };
    let next = 0;
    let finished = 0;
    const drawNext = async (): Promise<void> => {
      const tab: DrawingTab = { page: await context.newPage(), switched: 0 };
      try {
        for (let index = next++; index < request.pages.length; index = next++) {
          control.signal.throwIfAborted();
          const target = request.pages[index];
          if (target === undefined) continue;
          drawn[index] = await capturePage(tab, request, target, words, window);
          control.onDrawn(++finished);
        }
      } finally {
        await tab.page.close().catch(() => undefined);
      }
    };
    const tabs = Array.from(
      { length: tabsFor(request.pages.length) },
      drawNext,
    );
    await Promise.allSettled(tabs);
    control.signal.throwIfAborted();
    await Promise.all(tabs);
    const shots: ScreenShots = new Map(
      request.pages.flatMap((target, index) => {
        const shot = drawn[index];
        return shot ? [[target.id, shot] as const] : [];
      }),
    );
    return await use(shots, context, words);
  } finally {
    control.signal.removeEventListener("abort", closeOnAbort);
    await close();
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
