import { structureOnly } from "../../config";
import { loadWorkspace, ownerAccount, Sessions } from "../page-verify";
import { launchBrowser } from "../page-verify/browser";
import { previewFrameOf } from "../page-verify/mockup";
import type { BrowserContext, Page } from "../page-verify/playwright";
import {
  isExpectedFailure,
  isResourceLoadError,
  waitSettled,
} from "../page-verify/render";
import { frameDrawn, shootFrame, studioUrl } from "../page-verify/studio-frame";
import { BrowserFailureSchema } from "../tool";
import type { PageFacts } from "./analysis";
import { readContrast } from "./contrast";
import { emptySketchPaths, type FrameFacts, readFrame } from "./frame-probe";
import {
  assemblePage,
  assembleReport,
  type ConsoleMessage,
  type ContrastRead,
  type MockupPageReport,
  type MockupVerifyReport,
  type PageObservation,
  type RequestFailure,
  withheldScreenshot,
} from "./report";

/** Wide enough that the viewer draws the 1280 px desktop frame unscaled beside its panels. */
const WINDOW = { width: 2400, height: 1000 };
const MAX_SCREENSHOT_HEIGHT_PX = 3000;
const HTTP_NOT_FOUND = 404;
const HTTP_ERROR_STATUS = 400;

/** What `mockup_verify` draws. */
export interface VerifyRequest {
  mockup: string;
  pages: readonly PageFacts[];
  /** One page was named: its screenshot is always attached. */
  single: boolean;
  /** The dashboard origin, such as `http://localhost:3001`. */
  origin: string;
}

/** The report of a run and the PNG of each page it attaches. */
export interface VerifyOutcome {
  report: MockupVerifyReport;
  screenshots: Buffer[];
}

/** Listens to the Studio page, whose console and requests include those of the preview frame it holds. */
function listen(page: Page) {
  const messages: ConsoleMessage[] = [];
  const requests: RequestFailure[] = [];
  page.on("console", (message) => {
    const level = message.type();
    if (level !== "error" && level !== "warning") return;
    const text = message.text();
    if (level === "error" && isResourceLoadError(text)) return;
    messages.push({ level, text });
  });
  page.on("pageerror", (error) => {
    messages.push({ level: "error", text: `${error.name}: ${error.message}` });
  });
  page.on("response", (response) => {
    if (response.status() < HTTP_ERROR_STATUS) return;
    requests.push({
      method: response.request().method(),
      url: response.url(),
      status: response.status(),
    });
  });
  page.on("requestfailed", (request) => {
    const failure = request.failure()?.errorText ?? "failed";
    if (isExpectedFailure(failure)) return;
    requests.push({ method: request.method(), url: request.url() });
  });
  return { messages, requests };
}

async function frameFactsOf(
  page: Page,
): Promise<{ frame?: FrameFacts; emptySketches: string[] }> {
  const preview = previewFrameOf(page);
  if (preview === undefined) return { emptySketches: [] };
  await waitSettled(preview);
  return {
    frame: await readFrame(preview),
    emptySketches: await emptySketchPaths(preview),
  };
}

/**
 * Draws one page in the viewer and reports it. The contrast alerts are read
 * on the first page, `readsContrast`, once the design system has loaded.
 */
async function verifyPage(
  context: BrowserContext,
  request: VerifyRequest,
  facts: PageFacts,
  readsContrast: boolean,
): Promise<{ page: MockupPageReport; shot?: Buffer; contrast?: ContrastRead }> {
  const page = await context.newPage();
  try {
    await page.setViewportSize(WINDOW);
    const heard = listen(page);
    const response = await page.goto(
      studioUrl({
        name: request.mockup,
        page: facts.id,
        origin: request.origin,
      }),
      { waitUntil: "load" },
    );
    if (response?.status() === HTTP_NOT_FOUND) {
      throw new Error(
        "The dashboard serves no /studio viewer: it ships with the mockup engine, in development only.",
      );
    }
    const drawn = await frameDrawn(page, facts.hasBlocks);
    const { frame, emptySketches } = drawn
      ? await frameFactsOf(page)
      : { frame: undefined, emptySketches: [] };
    const contrast = readsContrast ? await readContrast(page) : undefined;
    const observation: PageObservation = {
      facts,
      drawn,
      console: heard.messages,
      requests: heard.requests,
      emptySketches,
      ...(frame && { frame }),
    };
    const restricted = structureOnly() && facts.drawsLiveBlocks;
    const report = assemblePage(observation, {
      origin: request.origin,
      restricted,
    });
    const withheld = drawn
      ? withheldScreenshot(report, { single: request.single, restricted })
      : "the Studio drew no preview frame";
    if (withheld !== undefined) {
      return {
        page: { ...report, screenshot: `not attached: ${withheld}` },
        ...(contrast && { contrast }),
      };
    }
    const shot = await shootFrame(page, WINDOW, {
      maxHeight: MAX_SCREENSHOT_HEIGHT_PX,
    }).catch((error: unknown) =>
      error instanceof Error ? error : new Error(String(error)),
    );
    if (shot instanceof Error) {
      return {
        page: {
          ...report,
          screenshot: `not attached: ${BrowserFailureSchema.parse(shot)}`,
        },
        ...(contrast && { contrast }),
      };
    }
    return {
      page: { ...report, screenshot: "attached" },
      shot,
      ...(contrast && { contrast }),
    };
  } finally {
    await page.close();
  }
}

/**
 * Draws each page in the dashboard's `/studio` viewer on sample data, signed
 * in as the platform owner in the headless Chromium `page_verify` drives, and
 * reports what is wrong with what it drew. Rejects when the run cannot happen:
 * no dashboard, no viewer, no Chromium.
 */
export async function verifyMockup(
  request: VerifyRequest,
): Promise<VerifyOutcome> {
  const workspace = await loadWorkspace();
  const browser = await launchBrowser();
  const sessions = new Sessions(browser, request.origin, {
    locale: "en-US",
    colorScheme: "light",
    deviceScaleFactor: 1,
  });
  try {
    const context = await sessions.contextFor(ownerAccount(workspace), {
      submit: false,
      writes: [],
    });
    const pages: MockupPageReport[] = [];
    const screenshots: Buffer[] = [];
    let contrast: ContrastRead = { alerts: [] };
    for (const [index, facts] of request.pages.entries()) {
      const verified = await verifyPage(context, request, facts, index === 0);
      pages.push(verified.page);
      if (verified.shot) screenshots.push(verified.shot);
      if (verified.contrast) contrast = verified.contrast;
    }
    return {
      report: assembleReport(request.mockup, contrast, pages),
      screenshots,
    };
  } finally {
    await browser.close();
    await sessions.close();
  }
}
