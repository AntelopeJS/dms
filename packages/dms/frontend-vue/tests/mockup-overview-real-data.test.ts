// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MockupPageState } from "../layers/dms-ui/app/entries/utils/mockup";
import { mockupPage, type MountedViewer } from "./helpers/mockup-runtime";
import { mountOverviewViewer, overviewDriver } from "./helpers/mockup-overview";

const SAMPLE_TREE = [{ type: "KpiCard", options: { title: "Sample" } }];
const REAL_TREE = [{ type: "KpiCard", options: { fetchUrl: "/api/kpi" } }];
const SAMPLE_SRC = "/dms-preview?fixtures=only&frame=overview";

const CONVERTED = mockupPage({
  id: "live",
  title: "Live",
  tree: SAMPLE_TREE,
  realTree: REAL_TREE,
  livePage: { ref: "/orders" },
});
const HAND_MADE = mockupPage({ id: "made", title: "Made", tree: SAMPLE_TREE });

let viewer: MountedViewer;
const { find, spyOn, sayFrom, measure, bootLive } = overviewDriver(
  () => viewer,
);

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

async function openBoard(pages: MockupPageState[]): Promise<void> {
  ({ viewer } = await mountOverviewViewer(
    pages.length,
    [],
    { name: "demo" },
    pages,
  ));
  await measure();
  await bootLive();
}

const frameSrc = (page: string) =>
  find(`[data-dms-mockup-overview-slot="${page}"] iframe`)?.getAttribute("src");

/** The tree the slot's preview is asked to draw once it reports ready again. */
async function drawnTree(page: string) {
  const posted = spyOn(page);
  await sayFrom(page, { type: "ready" });
  return posted.find((message) => message.type === "render")?.tree;
}

describe("the Overview board", () => {
  it("draws a page converted from a live page on its fixtures like a hand-made one, in the fixtures-only frame (fails when a converted slot draws its live tree)", async () => {
    await openBoard([CONVERTED, HAND_MADE]);

    expect(frameSrc("live")).toBe(SAMPLE_SRC);
    expect(await drawnTree("live")).toEqual(SAMPLE_TREE);
    expect(frameSrc("made")).toBe(SAMPLE_SRC);
    expect(await drawnTree("made")).toEqual(SAMPLE_TREE);
  });
});
