// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MockupPageState } from "../layers/dms-ui/app/entries/utils/mockup";
import {
  captureKey,
  clearMockupCaptures,
} from "../layers/dms-ui/app/entries/utils/mockupCaptures";
import {
  mockupPreviewPath,
  readsRealData,
} from "../layers/dms-ui/app/entries/utils/mockupRealData";
import { defined } from "./helpers/defined";
import {
  flush,
  VIEWER_LOCALE,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import {
  mountOverviewViewer,
  overviewDriver,
  overviewPages,
} from "./helpers/mockup-overview";

let viewer: MountedViewer;

const { find, measure, bootLive, openOverview } = overviewDriver(() => viewer);

afterEach(() => {
  viewer.unmount();
  clearMockupCaptures("demo");
  vi.unstubAllGlobals();
});

const SAMPLE_DOCUMENT = mockupPreviewPath(false, "page");
const LIVE_DOCUMENT = mockupPreviewPath(true, "page");
const IDLE_WAIT_MS = 400;

const SAMPLES = overviewPages(3);

/** Page `index` of {@link SAMPLES} as a page converted from a live page, which reads its live routes. */
function liveVersionOf(index: number): MockupPageState {
  return {
    ...defined(SAMPLES[index]),
    realTree: [{ type: "KpiCard", options: { fetchUrl: "/api/kpi" } }],
    livePage: { ref: "/orders" },
  };
}

/** Opens the Overview of `pages`, each captured as it draws now, so the page view's frame boots once the browser is idle. */
async function openBoardOf(pages: MockupPageState[]): Promise<void> {
  const stored = Object.fromEntries(
    pages.map((page) => [
      page.id,
      {
        key: captureKey(
          page,
          readsRealData(page, undefined),
          VIEWER_LOCALE,
          {},
          "light",
        ),
        src: "data:image/webp;base64,AAAA",
        height: 900,
      },
    ]),
  );
  ({ viewer } = await mountOverviewViewer(
    pages.length,
    [],
    { name: "demo" },
    pages,
    { stored },
  ));
  await measure();
  await bootLive();
  await new Promise((resolve) => setTimeout(resolve, IDLE_WAIT_MS));
  await viewer.say({ type: "ready" });
}

const frame = () =>
  viewer.host.querySelector<HTMLIFrameElement>(
    "[data-dms-mockup-canvas] iframe",
  );

async function openPage(page: string): Promise<void> {
  find(`[data-dms-mockup-overview-frame="${page}"]`)?.dispatchEvent(
    new MouseEvent("dblclick", { bubbles: true }),
  );
  await flush();
}

describe("the page view's frame in a mockup of real data and sample pages", () => {
  it("boots for no page while the Overview shows, so opening a page that reads fixtures replaces nothing when the first page reads real data (fails when the first page's mode picks the document the frame boots with)", async () => {
    await openBoardOf([liveVersionOf(0), ...SAMPLES.slice(1)]);
    const booted = frame();
    expect(booted?.getAttribute("src")).toBe(SAMPLE_DOCUMENT);

    await openPage("p2");

    expect(frame()).toBe(booted);
    expect(frame()?.getAttribute("src")).toBe(SAMPLE_DOCUMENT);
  });

  it("keeps the document it has when the Overview shows again, and replaces it only for a page that reads the other mode (fails when returning to the Overview boots the first page's document again)", async () => {
    await openBoardOf([
      defined(SAMPLES[0]),
      liveVersionOf(1),
      ...SAMPLES.slice(2),
    ]);
    const sample = frame();

    await openPage("p2");
    const live = frame();

    expect(live).not.toBe(sample);
    expect(live?.getAttribute("src")).toBe(LIVE_DOCUMENT);

    await openOverview({ boot: false });

    expect(frame()).toBe(live);
    expect(frame()?.getAttribute("src")).toBe(LIVE_DOCUMENT);

    await openPage("p2");

    expect(frame()).toBe(live);
  });
});
