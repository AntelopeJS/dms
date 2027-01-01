import { expect } from "chai";
import { JSDOM } from "jsdom";
import { captureScreens } from "../../../mcp/mockup-export";
import type { BrowserContext, Locator, Page } from "../../../mcp/page-verify";
import { budget } from "../../helpers/budgets";
import { domPage, inWindow } from "../../helpers/dom-page";

const LOADS_PER_100_PAGES = budget("mockupExport", "viewerLoadsPer100Pages");

/** The Studio's page view with a page drawn: the stage acknowledged it, and the frame has faded in. */
const DRAWN_VIEWER =
  '<div data-dms-mockup-canvas><div data-dms-mockup-activation data-dms-mockup-acknowledged><iframe style="opacity: 1"></iframe></div></div>';

const ACKNOWLEDGED = "data-dms-mockup-acknowledged";

/**
 * The Studio as `switchStudioView` finds it: a page opened through its
 * history clears the stage's acknowledgment, then the frame acknowledges the
 * page drawn. It ignores `ignored`, as a viewer that broke does.
 */
function viewerWindow(onOpen: (page: string) => void, ignored?: string) {
  const dom = new JSDOM(DRAWN_VIEWER, { url: "http://dms.test/" });
  const stage = dom.window.document.querySelector(`[${ACKNOWLEDGED}]`);
  dom.window.addEventListener("popstate", () => {
    const page = new URL(dom.window.location.href).searchParams.get("page");
    if (stage === null || page === null || page === ignored) return;
    onOpen(page);
    stage.removeAttribute(ACKNOWLEDGED);
    queueMicrotask(() => stage.setAttribute(ACKNOWLEDGED, ""));
  });
  return dom;
}

/**
 * A browser of tabs that each show the Studio with its page drawn, and count
 * the Studio's loads and the pages opened inside it. `failing` neither opens
 * inside the Studio nor loads.
 */
function studioBrowser(failing?: string) {
  const loads: string[] = [];
  const opened: string[] = [];
  const shooting = (locator: Locator): Locator => ({
    ...locator,
    first: () => shooting(locator.first()),
    screenshot: async () => Buffer.from("png"),
  });
  const tab = (): Page => {
    const base = domPage({ content: DRAWN_VIEWER });
    const viewer = viewerWindow((page) => opened.push(page), failing);
    return {
      ...base,
      goto: async (url, options) => {
        if (new URL(url).searchParams.get("page") === failing) {
          throw new Error("net::ERR_ABORTED");
        }
        loads.push(url);
        return base.goto(url, options);
      },
      evaluate: async <R, A>(read: (...args: A[]) => R, ...args: A[]) =>
        inWindow(viewer, () => read(...args)),
      locator: (selector) => shooting(base.locator(selector)),
    };
  };
  const context: BrowserContext = {
    ...domPage({ content: "" }).context(),
    newPage: async () => tab(),
  };
  return {
    open: async () => ({ context, close: async () => undefined }),
    loads,
    opened,
  };
}

function capture(
  ids: readonly string[],
  browser: ReturnType<typeof studioBrowser>,
) {
  return captureScreens(
    {
      name: "fleet-crm",
      pages: ids.map((id) => ({ id, hasBlocks: false })),
      origin: "http://dms.test",
    },
    { onDrawn: () => undefined, signal: new AbortController().signal },
    async (shots) => shots,
    browser.open,
  );
}

const HUNDRED_PAGES = Array.from(
  { length: 100 },
  (_, index) => `page-${index}`,
);

describe("mockup export capture", () => {
  it("draws 100 pages in page order with the Studio loaded at most as often as the budget allows (fails when each page loads the Studio anew)", async () => {
    const browser = studioBrowser();
    const shots = await capture(HUNDRED_PAGES, browser);
    expect([...shots.keys()]).to.deep.equal(HUNDRED_PAGES);
    expect(browser.loads.length).to.be.at.most(LOADS_PER_100_PAGES);
    expect(browser.loads.length + browser.opened.length).to.equal(100);
  });

  it("leaves out a page its tab fails to open and draws every other one (fails when one failed page stops its tab or the export)", async () => {
    const failing = HUNDRED_PAGES[50];
    const browser = studioBrowser(failing);
    const shots = await capture(HUNDRED_PAGES, browser);
    expect([...shots.keys()]).to.deep.equal(
      HUNDRED_PAGES.filter((id) => id !== failing),
    );
  });
});
