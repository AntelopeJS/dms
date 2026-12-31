// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { FIRST_DESIGN } from "./helpers/mockup-design-fingerprint";
import type { MockupPageState } from "../layers/dms-ui/app/entries/utils/mockup";
import {
  captureKey,
  clearMockupCaptures,
} from "../layers/dms-ui/app/entries/utils/mockupCaptures";
import { mockupPreviewPath } from "../layers/dms-ui/app/entries/utils/mockupPreview";
import { defined } from "./helpers/defined";
import {
  flush,
  mockupState,
  rendered,
  VIEWER_LOCALE,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { flushLoaded } from "./helpers/mockup-viewer-parts";
import {
  mountOverviewViewer,
  overviewDriver,
  overviewPages,
} from "./helpers/mockup-overview";
import type { StoredPageCapture } from "./helpers/mockup-page-captures-backend";
import {
  DATABASE_SEGMENT,
  ENTITIES,
  PAGES_SEGMENT,
} from "./helpers/mockup-database";

let viewer: MountedViewer;
let runtime: MockupRuntime;

const {
  find,
  findAll,
  live,
  measure,
  bootLive,
  drawFrom,
  spyOn,
  openOverview,
} = overviewDriver(() => viewer);

afterEach(() => {
  viewer.unmount();
  clearMockupCaptures("demo");
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const SRC = "data:image/webp;base64,AAAA";
const LAYOUT = [
  { path: "block-0", rect: { x: 0, y: 100, width: 400, height: 200 } },
];
const PAGES = overviewPages(3);
const IDLE_WAIT_MS = 400;
const FADE_WAIT_MS = 250;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function held(
  page: MockupPageState | undefined,
  key?: string,
): StoredPageCapture {
  return {
    key: key ?? captureKey(defined(page), VIEWER_LOCALE, FIRST_DESIGN, "light"),
    src: SRC,
    height: 900,
    blocks: LAYOUT,
  };
}

/** Every page captured as it draws now. */
const ALL_HELD = {
  p1: held(PAGES[0]),
  p2: held(PAGES[1]),
  p3: held(PAGES[2]),
};

async function openBoard(stored: Record<string, StoredPageCapture>) {
  ({ viewer, runtime } = await mountOverviewViewer(
    PAGES.length,
    [],
    {},
    PAGES,
    { stored },
  ));
  await measure();
  await bootLive();
}

/** Boots the page view's frame, once the Overview settled and the browser is idle, and has it say it is ready. */
async function warmFrame(): Promise<void> {
  await wait(IDLE_WAIT_MS);
  await viewer.say({ type: "ready" });
}

const frame = () =>
  viewer.host.querySelector<HTMLIFrameElement>(
    "[data-dms-mockup-canvas] iframe",
  );
const phase = () =>
  find("[data-dms-mockup-activation]")?.getAttribute(
    "data-dms-mockup-activation",
  );
const image = () => find("[data-dms-mockup-activation-capture]");
const isHidden = () => frame()?.classList.contains("opacity-0");

async function openPage(page: string): Promise<void> {
  find(`[data-dms-mockup-overview-frame="${page}"]`)?.dispatchEvent(
    new MouseEvent("dblclick", { bubbles: true }),
  );
  await flush();
}

const lastRenderScope = () => rendered(viewer.posted).at(-1)?.scope;

/** Has the frame say it drew the render it was handed last. */
async function acknowledge(): Promise<void> {
  await viewer.say({ type: "drawn", scope: defined(lastRenderScope()) });
}

describe("the page view's frame while the Overview shows", () => {
  it("boots in idle time once the Overview has every page, and is handed no page while the Overview shows (fails when it boots with the viewer, or draws the first page behind the Overview)", async () => {
    await openBoard(ALL_HELD);
    expect(frame()?.getAttribute("src")).toBeNull();

    await warmFrame();
    await viewer.publish(
      "state",
      mockupState({ revision: 2, pages: overviewPages(3) }),
    );

    expect(frame()?.getAttribute("src")).toBe(mockupPreviewPath("page"));
    expect(rendered(viewer.posted)).toEqual([]);
  });

  it("stays unbooted while the Overview still draws pages live to capture them (fails when the frame boots at once and competes with their boots)", async () => {
    await openBoard({});

    await wait(IDLE_WAIT_MS);

    expect(frame()?.getAttribute("src")).toBeNull();
  });
});

/** Has the browser animate, which the helpers of the Overview turn off. */
function allowMotion(): void {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

describe("opening a page", () => {
  it("shows the page's capture in the frame's place, the frame unseen and handed one render, until the frame says it drew that render, and fades the frame in over it (fails when the previous page or a blank shows, or the image goes as the frame starts to fade in)", async () => {
    await openBoard(ALL_HELD);
    await warmFrame();
    allowMotion();

    await openPage("p2");

    expect(phase()).toBe("rendering");
    expect(image()?.getAttribute("src")).toBe(SRC);
    expect(image()?.getAttribute("data-dms-mockup-activation-capture")).toBe(
      "p2",
    );
    expect(isHidden()).toBe(true);
    expect(rendered(viewer.posted)).toHaveLength(1);

    await acknowledge();

    expect(phase()).toBe("drawn");
    expect(isHidden()).toBe(false);
    expect(image()).not.toBeNull();

    await wait(FADE_WAIT_MS);

    expect(image()).toBeNull();
    expect(isHidden()).toBe(false);
  });

  it("shows the frame on the acknowledgment of the render it was handed, whatever layout it reports, so the same page reopened and a page laid out as the one before show at once (fails when the frame waits for a layout that differs from the last, which neither reports, and hides the page for the time limit)", async () => {
    await openBoard(ALL_HELD);
    await warmFrame();

    await openPage("p2");
    await viewer.say({ type: "layout", blocks: LAYOUT });
    expect(phase()).toBe("rendering");
    await acknowledge();
    expect(phase()).toBe("drawn");

    await openOverview({ boot: false });
    await openPage("p2");
    await viewer.say({ type: "layout", blocks: LAYOUT });
    expect(phase()).toBe("rendering");
    expect(isHidden()).toBe(true);
    await acknowledge();
    expect(phase()).toBe("drawn");
    expect(isHidden()).toBe(false);

    runtime.route.query = { page: "p3" };
    await flush();
    await viewer.say({ type: "layout", blocks: LAYOUT });
    expect(phase()).toBe("swapping");
    expect(isHidden()).toBe(false);
    await acknowledge();
    expect(phase()).toBe("drawn");
  });

  it("shows the frame of a page followed in Preview, which reports no layout, once it says it drew the render (fails when the frame waits for a layout report that Preview never makes)", async () => {
    await openBoard(ALL_HELD);
    await warmFrame();
    await openPage("p2");
    await acknowledge();
    find("[data-dms-mockup-preview-toggle]")?.click();
    await flush();

    await viewer.say({ type: "navigate", id: "p3" });

    expect(phase()).toBe("swapping");
    expect(isHidden()).toBe(false);
    await acknowledge();
    expect(phase()).toBe("drawn");
    expect(isHidden()).toBe(false);
  });
});

describe("switching pages", () => {
  it("keeps the drawn page's frame seen and opaque, with no capture over it and taking no click, while another page swaps in, and ends the swap on the acknowledgment of the new page alone (fails when switching pages hides the frame, shows the new page's capture over it, lets a click on the old page select a block of the new one, or lets the old page's acknowledgment end the swap)", async () => {
    await openBoard(ALL_HELD);
    await warmFrame();
    allowMotion();
    await openPage("p2");
    await acknowledge();
    await wait(FADE_WAIT_MS);
    const first = defined(lastRenderScope());

    runtime.route.query = { page: "p3" };
    await flush();

    expect(phase()).toBe("swapping");
    expect(isHidden()).toBe(false);
    expect(frame()?.classList.contains("pointer-events-none")).toBe(true);
    expect(image()).toBeNull();
    expect(rendered(viewer.posted).at(-1)?.header?.title).toBe("Page 3");

    await viewer.say({ type: "drawn", scope: first });

    expect(phase()).toBe("swapping");

    await acknowledge();

    expect(phase()).toBe("drawn");
    expect(isHidden()).toBe(false);
    expect(frame()?.classList.contains("pointer-events-none")).toBe(false);
    expect(image()).toBeNull();
  });

  it("renders, with the capture and the fade, a page opened from the Overview after another was drawn, as the frame holds a stale page there (fails when the stale frame is shown as the Overview's page opens)", async () => {
    await openBoard(ALL_HELD);
    await warmFrame();
    allowMotion();
    await openPage("p2");
    await acknowledge();
    await wait(FADE_WAIT_MS);
    await openOverview({ boot: false });

    await openPage("p3");

    expect(phase()).toBe("rendering");
    expect(isHidden()).toBe(true);
    expect(image()?.getAttribute("data-dms-mockup-activation-capture")).toBe(
      "p3",
    );
  });

  it("keeps the frame unseen for the acknowledgment of the page opened before, which names that page's render (fails when any acknowledgment shows the frame)", async () => {
    await openBoard(ALL_HELD);
    await warmFrame();
    await openPage("p2");
    const before = defined(lastRenderScope());

    runtime.route.query = { page: "p3" };
    await flush();
    await viewer.say({ type: "drawn", scope: before });

    expect(phase()).toBe("rendering");
    expect(isHidden()).toBe(true);
    await acknowledge();
    expect(phase()).toBe("drawn");
  });

  it("shows the frame anyway when it never acknowledges the render in time, as a frame that failed to draw it, without marking it acknowledged until it does (fails when such a page stays hidden for good, or an export takes the picture of a page the frame has not drawn)", async () => {
    await openBoard(ALL_HELD);
    await warmFrame();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    await openPage("p2");
    expect(phase()).toBe("rendering");
    await vi.advanceTimersByTimeAsync(2_100);

    expect(phase()).toBe("drawn");
    expect(isHidden()).toBe(false);
    expect(find("[data-dms-mockup-acknowledged]")).toBeNull();

    await acknowledge();

    expect(find("[data-dms-mockup-acknowledged]")).not.toBeNull();

    runtime.route.query = { page: "p3" };
    await flush();

    expect(phase()).toBe("swapping");
    expect(find("[data-dms-mockup-acknowledged]")).toBeNull();
  });
});

describe("the image shown in the frame's place", () => {
  it("takes the image away as the frame is shown when the visitor reduces motion, since nothing fades (fails when the image waits for a fade that does not happen)", async () => {
    await openBoard(ALL_HELD);
    await warmFrame();

    await openPage("p2");
    await acknowledge();

    expect(phase()).toBe("drawn");
    expect(image()).toBeNull();
    expect(isHidden()).toBe(false);
  });

  it("shows no image and keeps the frame unseen for a page that was never captured, until the frame says it drew it (fails when the frame shows the page it drew before)", async () => {
    await openBoard({ p1: held(PAGES[0]), p3: held(PAGES[2]) });
    await warmFrame();
    await bootLive();
    expect(live("p2")).not.toBeNull();

    await openPage("p2");
    await viewer.say({ type: "ready" });

    expect(phase()).toBe("rendering");
    expect(image()).toBeNull();
    expect(isHidden()).toBe(true);

    await acknowledge();

    expect(isHidden()).toBe(false);
  });

  it("shows the capture of the second page, and draws that page, when it is opened while the first still renders (fails when the first page's render, drawn first, shows the frame of the second)", async () => {
    await openBoard(ALL_HELD);
    await warmFrame();
    await openPage("p1");
    expect(image()?.getAttribute("data-dms-mockup-activation-capture")).toBe(
      "p1",
    );

    runtime.route.query = { page: "p3" };
    await flush();

    expect(image()?.getAttribute("data-dms-mockup-activation-capture")).toBe(
      "p3",
    );
    expect(phase()).toBe("rendering");
    expect(isHidden()).toBe(true);

    await acknowledge();

    expect(phase()).toBe("drawn");
    expect(rendered(viewer.posted).at(-1)?.header?.title).toBe("Page 3");
  });

  it("shows no capture of a page whose key is not the page's now, so an edited page never shows its old drawing under the new one (fails when the capture is shown whatever key it was drawn from)", async () => {
    await openBoard({
      p1: held(PAGES[0]),
      p2: held(PAGES[1], "c1-old"),
      p3: held(PAGES[2]),
    });
    await warmFrame();

    await openPage("p3");
    await viewer.say({ type: "ready" });
    await acknowledge();
    await wait(FADE_WAIT_MS);
    await openOverview({ boot: false });
    await openPage("p2");

    expect(image()).toBeNull();
    expect(isHidden()).toBe(true);
  });
});

describe("the module store opened from a page", () => {
  it("is swapped in as a page is, with no page's capture in its place, and ends once the frame says it drew the store (fails when the store shows the capture of the first page, hides the page to draw it, or waits out the time limit for an acknowledgment that never comes)", async () => {
    await openBoard(ALL_HELD);
    await warmFrame();
    await openPage("p2");
    await acknowledge();
    await wait(FADE_WAIT_MS);

    await viewer.say({ type: "modules" });

    expect(phase()).toBe("swapping");
    expect(image()).toBeNull();
    expect(isHidden()).toBe(false);
    await acknowledge();
    expect(phase()).toBe("drawn");
    expect(isHidden()).toBe(false);
  });
});

describe("the Overview while a page is open", () => {
  const stale = () => ({
    ...ALL_HELD,
    p1: held(PAGES[0], "c1-old"),
  });

  it("keeps its live frame, booted and holding its page, and comes back as it was (fails when the pool is torn down with the page opened)", async () => {
    await openBoard(stale());
    const before = live("p1")?.querySelector("iframe");
    expect(before).not.toBeNull();

    await openPage("p2");
    expect(find("[data-dms-mockup-overview]")?.style.display).toBe("none");
    await openOverview({ boot: false });

    expect(live("p1")?.querySelector("iframe")).toBe(before);
    expect(findAll("[data-dms-mockup-overview-preview]")).toHaveLength(1);
  });

  it("draws and captures nothing while hidden, and catches up once it shows again (fails when a hidden slot renders each state or captures a frame that has no box)", async () => {
    await openBoard(stale());
    const posted = spyOn("p1");
    await openPage("p2");

    await viewer.publish(
      "state",
      mockupState({ revision: 3, pages: overviewPages(3) }),
    );
    await drawFrom("p1", LAYOUT);

    expect(posted).toEqual([]);

    await openOverview({ boot: false });

    expect(posted.map(({ type }) => type)).toContain("render");
    expect(posted.map(({ type }) => type)).toContain("capture");
  });

  it("answers Space to the page on screen, which holds the Hand until the key is up, and not to the hidden canvas (fails when Space is left to the browser's own scroll, or the Hand stays on after the key is up)", async () => {
    await openBoard(ALL_HELD);
    await openPage("p2");
    expect(find("[data-dms-mockup-page-pan]")).toBeNull();

    const event = new KeyboardEvent("keydown", {
      code: "Space",
      key: " ",
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(event);
    await flush();

    expect(event.defaultPrevented).toBe(true);
    expect(find("[data-dms-mockup-page-pan]")).not.toBeNull();

    window.dispatchEvent(
      new KeyboardEvent("keyup", { code: "Space", key: " " }),
    );
    await flush();

    expect(find("[data-dms-mockup-page-pan]")).toBeNull();
  });
});

describe("the page view's frame under the DB explorer", () => {
  it("drops its document while the explorer is open, and once it closes renders the page in a new document behind its capture (fails when the frame keeps its page loaded under the explorer, or shows a blank frame on the way back)", async () => {
    await openBoard(ALL_HELD);
    await viewer.publish(
      "state",
      mockupState({ revision: 2, pages: PAGES, entities: ENTITIES }),
    );
    await warmFrame();
    await openPage("p2");
    await acknowledge();
    await wait(FADE_WAIT_MS);
    const drawn = frame();
    expect(phase()).toBe("drawn");
    expect(drawn?.getAttribute("src")).toBe(mockupPreviewPath("page"));

    find(DATABASE_SEGMENT)?.click();
    await flush();
    await flushLoaded();
    expect(find("[data-dms-mockup-database]")).not.toBeNull();
    expect(frame()?.getAttribute("src")).toBeNull();
    expect(drawn?.isConnected).toBe(false);

    find(PAGES_SEGMENT)?.click();
    await flush();
    expect(frame()?.getAttribute("src")).toBe(mockupPreviewPath("page"));
    expect(phase()).toBe("rendering");
    expect(image()?.getAttribute("data-dms-mockup-activation-capture")).toBe(
      "p2",
    );
    expect(isHidden()).toBe(true);
  });
});
