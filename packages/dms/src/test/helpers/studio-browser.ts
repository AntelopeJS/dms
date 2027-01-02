import { JSDOM } from "jsdom";
import type { BrowserContext, Locator, Page } from "../../mcp/page-verify";
import { domPage, inWindow } from "./dom-page";

/** The Studio's page view with a page drawn: the stage acknowledged it, and the frame has faded in. */
const DRAWN_VIEWER =
  '<div data-dms-mockup-canvas><div data-dms-mockup-activation data-dms-mockup-acknowledged><iframe style="opacity: 1"></iframe></div></div>';

const ACKNOWLEDGED = "data-dms-mockup-acknowledged";

/**
 * The Studio as `switchStudioView` finds it: a page, or a state of a page,
 * opened through its history clears the stage's acknowledgment when it is
 * not the one drawn, then the frame acknowledges it drawn. It ignores
 * `ignored`, as a viewer that broke does.
 */
function viewerWindow(onOpen: (page: string) => void, ignored?: string) {
  const dom = new JSDOM(DRAWN_VIEWER, { url: "http://dms.test/" });
  const stage = dom.window.document.querySelector(`[${ACKNOWLEDGED}]`);
  let drawn: string | undefined;
  dom.window.addEventListener("popstate", () => {
    const query = new URL(dom.window.location.href).searchParams;
    const page = query.get("page");
    const shown = `${page}~${query.get("state") ?? ""}`;
    if (stage === null || page === null || page === ignored) return;
    if (shown === drawn) return;
    drawn = shown;
    onOpen(page);
    stage.removeAttribute(ACKNOWLEDGED);
    queueMicrotask(() => stage.setAttribute(ACKNOWLEDGED, ""));
  });
  return dom;
}

/** What {@link studioBrowser} changes in the Studio it fakes. */
interface StudioOptions {
  /** A page that neither opens inside the Studio nor loads. */
  failing?: string;
  /** The picture the viewer encodes of each PNG, as the customer file's own code does. */
  encode?: Window["dmsPictureImages"];
  /** Called at each load of the Studio, before it shows the page. */
  onLoad?: () => void;
}

/**
 * A browser of tabs that each show the Studio with its page drawn, and count
 * the Studio's loads and the pages opened inside it.
 */
export function studioBrowser({ failing, encode, onLoad }: StudioOptions = {}) {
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
    viewer.window.dmsPictureImages = encode;
    return {
      ...base,
      goto: async (url, options) => {
        if (new URL(url).searchParams.get("page") === failing) {
          throw new Error("net::ERR_ABORTED");
        }
        loads.push(url);
        onLoad?.();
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
