import { expect } from "chai";
import {
  FRAME_SELECTOR,
  type Locator,
  type Page,
  shootFrame,
} from "../../../mcp/page-verify";
import { frameDrawn } from "../../../mcp/page-verify/studio-frame";
import { domPage } from "../../helpers/dom-page";

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ShotRecord {
  viewports: Array<{ width: number; height: number }>;
  pageShots: Array<{ style?: string; clip?: Box }>;
  frameShots: Array<{ style?: string }>;
}

function framedPage(box: Box | undefined) {
  const record: ShotRecord = { viewports: [], pageShots: [], frameShots: [] };
  const base = domPage({
    content:
      box === undefined
        ? "<div data-dms-mockup-canvas></div>"
        : "<div data-dms-mockup-canvas><iframe></iframe></div>",
    run(document) {
      const iframe = document.querySelector(FRAME_SELECTOR);
      if (iframe !== null && box !== undefined) {
        iframe.getBoundingClientRect = () => ({
          ...box,
          top: box.y,
          left: box.x,
          right: box.x + box.width,
          bottom: box.y + box.height,
          toJSON: () => box,
        });
      }
    },
  });

  const wrapLocator = (locator: Locator): Locator => ({
    ...locator,
    first: () => wrapLocator(locator.first()),
    last: () => wrapLocator(locator.last()),
    nth: (index) => wrapLocator(locator.nth(index)),
    locator: (selector) => wrapLocator(locator.locator(selector)),
    screenshot: async ({ style }) => {
      record.frameShots.push({ style });
      return Buffer.from("frame-png");
    },
    page: () => page,
  });

  const page: Page = {
    ...base,
    locator: (selector) => wrapLocator(base.locator(selector)),
    setViewportSize: async (size) => {
      record.viewports.push(size);
    },
    screenshot: async ({ style, clip }) => {
      record.pageShots.push({ style, clip });
      return Buffer.from("page-png");
    },
  };

  return { page, record };
}

describe("[unit] studio frame capture", () => {
  it("captures the frame directly without resizing when it fits the window", async () => {
    const { page, record } = framedPage({
      x: 40,
      y: 60,
      width: 1000,
      height: 500,
    });

    const png = await shootFrame(
      page,
      { width: 1280, height: 800 },
      { blank: [".secret"] },
    );

    expect(png.toString()).to.equal("frame-png");
    expect(record.viewports).to.deep.equal([]);
    expect(record.pageShots).to.deep.equal([]);
    expect(record.frameShots).to.have.length(1);
    expect(record.frameShots[0].style).to.include(".secret");
  });

  it("grows the viewport height with bottom margin when the frame extends past the window", async () => {
    const { page, record } = framedPage({
      x: 20,
      y: 50,
      width: 1000,
      height: 900,
    });

    const png = await shootFrame(page, { width: 1280, height: 700 });

    expect(png.toString()).to.equal("frame-png");
    expect(record.viewports).to.deep.equal([{ width: 1280, height: 1030 }]);
    expect(record.frameShots).to.have.length(1);
  });

  it("clips the page screenshot to maxHeight when the frame is taller than maxHeight", async () => {
    const { page, record } = framedPage({
      x: 10,
      y: 30,
      width: 900,
      height: 2000,
    });

    const png = await shootFrame(
      page,
      { width: 1280, height: 700 },
      { maxHeight: 800 },
    );

    expect(png.toString()).to.equal("page-png");
    expect(record.viewports).to.deep.equal([{ width: 1280, height: 910 }]);
    expect(record.frameShots).to.deep.equal([]);
    expect(record.pageShots).to.have.length(1);
    expect(record.pageShots[0].clip).to.deep.equal({
      x: 10,
      y: 30,
      width: 900,
      height: 800,
    });
  });

  it("falls back to a zero box and skips viewport resize when no frame element exists", async () => {
    const { page, record } = framedPage(undefined);

    const png = await shootFrame(page, { width: 1280, height: 700 });

    expect(png.toString()).to.equal("frame-png");
    expect(record.viewports).to.deep.equal([]);
    expect(record.frameShots).to.have.length(1);
  });
});

/** The page view whose frame the viewer acknowledges drawn, and fades in, once `waits` polls went by; never when `waits` is undefined. */
function drawingPage(waits: number | undefined) {
  const base = domPage({
    content:
      '<div data-dms-mockup-canvas><div data-dms-mockup-activation="rendering"><iframe style="opacity: 0"></iframe></div></div>',
  });
  let polls = 0;
  const show = () =>
    base.locator("[data-dms-mockup-activation]").evaluateAll(([stage]) => {
      stage?.setAttribute("data-dms-mockup-activation", "drawn");
      stage?.setAttribute("data-dms-mockup-acknowledged", "true");
      stage?.querySelector("iframe")?.setAttribute("style", "opacity: 1");
    });
  const page: Page = {
    ...base,
    waitForTimeout: async (ms) => {
      polls += 1;
      if (polls === waits) await show();
      return base.waitForTimeout(ms);
    },
  };
  const isShown = () =>
    base
      .locator("[data-dms-mockup-acknowledged] iframe")
      .evaluateAll((frames) => frames.length > 0);
  return { page, isShown };
}

describe("[unit] studio frame drawn", () => {
  it("waits for the viewer to show the page its frame acknowledged drawn, not for the frame element", async () => {
    const { page, isShown } = drawingPage(8);

    expect(await frameDrawn(page, false)).to.equal(true);
    expect(await isShown()).to.equal(true);
  });

  it("reports a frame that never acknowledges its page undrawn, so the export names it", async () => {
    const { page } = drawingPage(undefined);

    expect(await frameDrawn(page, false)).to.equal(false);
  });
});
