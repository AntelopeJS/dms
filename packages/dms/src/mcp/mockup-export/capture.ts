import { availableParallelism, totalmem } from "node:os";
import { loadWorkspace, ownerAccount, Sessions } from "../page-verify";
import { launchBrowser } from "../page-verify/browser";
import type { BrowserContext, Page } from "../page-verify/playwright";
import {
  frameDrawn,
  shootFrame,
  shortPageWindow,
  studioUrl,
  switchStudioView,
  type WindowSize,
} from "../page-verify/studio-frame";

/** Wide enough that the viewer draws the 1280 px desktop frame unscaled beside its panels. */
const VIEWPORT = { width: 2400, height: 1000 };
/** How high the picture of a short page is, as the Overview and the Flows tab draw it in the customer file. */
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

/** A page a capture draws: the id its picture is kept under, whether its tree holds a block the frame waits for, and the page and state it is when it is a state. */
export interface CaptureTarget {
  id: string;
  hasBlocks: boolean;
  state?: { page: string; name: string };
}

/** What a capture draws: the mockup, its pages, and the tenant SaaS mode shows. */
export interface CaptureRequest {
  name: string;
  pages: readonly CaptureTarget[];
  saasTenant?: string;
  /** The number of the version drawn, as it was; the spec as it is when absent. */
  version?: number;
  /** The dashboard origin, such as `http://localhost:3001`. */
  origin: string;
  /** The most pages drawn at once; {@link tabsFor} decides up to it, and by default. */
  tabs?: number;
}

/** The window the pages are drawn in, fitted once a short page showed how high its canvas must be. A tab opened at the window before it was fitted fits itself again. */
interface DrawingWindow {
  size: WindowSize;
  isFitted: boolean;
}

/** A tab of the capture: the browser page it draws in, the id of the page or state its viewer shows drawn, if any, and how many it opened since it last loaded the viewer. */
interface DrawingTab {
  page: Page;
  shown?: string;
  switched: number;
}

async function capturePage(
  tab: DrawingTab,
  request: CaptureRequest,
  target: CaptureTarget,
  window: DrawingWindow,
  onShot: CaptureControl["onShot"],
): Promise<boolean> {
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
      shown !== target.id &&
      tab.switched < SWITCHES_PER_LOAD &&
      (await switchStudioView(page, view));
    tab.switched = isSwitched ? tab.switched + 1 : 0;
    if (!isSwitched) await page.goto(studioUrl(view), { waitUntil: "load" });
    if (!(await frameDrawn(page, target.hasBlocks))) return false;
    tab.shown = target.id;
    if (!window.isFitted || window.size !== opened) {
      const fitted = await shortPageWindow(page, opened, SHORT_PAGE_HEIGHT);
      if (fitted) {
        size = fitted;
        Object.assign(window, { size: fitted, isFitted: true });
      }
    }
    await onShot(target, await shootFrame(page, size, { blank: BLANK }), page);
    return true;
  } catch {
    tab.shown = undefined;
    return false;
  }
}

/** How a capture reports its progress, what it does with each PNG, and what stops it. */
export interface CaptureControl {
  /** Called after each page, with the number of pages drawn so far. */
  onDrawn: (drawn: number) => void;
  /** Takes the PNG of `target` in the tab that drew it, which still shows it, before that tab draws its next page; a page whose call rejects is not drawn. */
  onShot: (target: CaptureTarget, png: Buffer, page: Page) => Promise<void>;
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

/** Launches the headless Chromium `page_verify` drives, signed in to the dashboard at `origin` as the platform owner; with `install` false, it downloads no Chromium, as {@link launchBrowser} says. */
export async function ownerBrowser(
  origin: string,
  { install = true }: { install?: boolean } = {},
): Promise<CaptureBrowser> {
  const workspace = await loadWorkspace();
  const browser = await launchBrowser(require, { install });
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
 * and hands the PNG of its frame to `control.onShot`: the page with the
 * dashboard's sidebar and header, as the viewer shows it on sample data.
 * Draws several pages at once, each in a tab of its own ({@link tabsFor}),
 * with reduced motion, so a chart a busy tab draws slowly is taken at its
 * last frame. Then answers what `use` makes of the ids of the pages drawn,
 * in page order, in the same browser. A page the viewer does not draw in
 * time, that fails to load, or whose PNG `onShot` refuses is not drawn, and
 * the others are drawn still. Reports each page through `control.onDrawn`,
 * and rejects once `control.signal` aborts, which closes the browser at
 * once. `open` gives the browser, the platform owner's by default.
 */
export async function captureScreens<Result>(
  request: CaptureRequest,
  control: CaptureControl,
  use: (drawn: readonly string[], context: BrowserContext) => Promise<Result>,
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
    const drawn: boolean[] = [];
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
          drawn[index] = await capturePage(
            tab,
            request,
            target,
            window,
            control.onShot,
          );
          control.onDrawn(++finished);
        }
      } finally {
        await tab.page.close().catch(() => undefined);
      }
    };
    const tabs = Array.from(
      {
        length: Math.min(
          request.tabs ?? MAX_TABS,
          tabsFor(request.pages.length),
        ),
      },
      drawNext,
    );
    await Promise.allSettled(tabs);
    control.signal.throwIfAborted();
    await Promise.all(tabs);
    return await use(
      request.pages.flatMap((target, index) => (drawn[index] ? target.id : [])),
      context,
    );
  } finally {
    control.signal.removeEventListener("abort", closeOnAbort);
    await close();
  }
}
