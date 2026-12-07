// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearMockupCaptures } from "../layers/dms-ui/app/entries/utils/mockupCaptures";
import {
  flush,
  mockupState,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { previewVariablesOf } from "./helpers/mockup-workbench";
import {
  mountOverviewViewer,
  overviewDriver,
  overviewPages,
} from "./helpers/mockup-overview";
import { stubObjectUrls } from "./helpers/object-urls";

let viewer: MountedViewer;
let runtime: MockupRuntime;

const { find, findAll, drawFrom, answerCapture, bootLive, measure, click } =
  overviewDriver(() => viewer);

const urls = stubObjectUrls();

const PAST_VERSION = {
  seq: 1,
  by: "you",
  comments: 0,
  summary: "Created",
  at: "2026-11-13T09:00:00.000Z",
};

const LAYOUT = [
  { path: "block-0", rect: { x: 0, y: 100, width: 400, height: 200 } },
];

afterEach(() => {
  viewer.unmount();
  clearMockupCaptures("demo");
  vi.unstubAllGlobals();
});

async function openBoard(count: number): Promise<void> {
  ({ viewer, runtime } = await mountOverviewViewer(
    count,
    [],
    { name: "demo" },
    overviewPages(count),
  ));
  vi.stubGlobal("fetch", async (url: string) => ({
    blob: async () => urls.created.find((made) => made.url === url)?.image,
  }));
  await measure();
  await bootLive();
}

const imageOf = (page: string) =>
  find(
    `[data-dms-mockup-overview-frame="${page}"]`,
  )?.querySelector<HTMLImageElement>("[data-dms-mockup-overview-capture]") ??
  null;
const urlOf = (page: string) => imageOf(page)?.getAttribute("src");
const livePages = () =>
  findAll("[data-dms-mockup-overview-slot]").flatMap((slot) => {
    const page = slot.getAttribute("data-dms-mockup-overview-slot");
    return page ? [page] : [];
  });

/** Has each live frame report its page drawn and answer the capture it is asked for, round after round, until every page has been captured. */
async function captureEveryPage(count: number): Promise<void> {
  for (let round = 0; round < count; round += 1) {
    for (const page of livePages()) {
      await drawFrom(page, LAYOUT);
      await answerCapture(
        page,
        new Blob([`${page}-${round}`], { type: "image/webp" }),
      );
    }
    await bootLive();
  }
}

describe("storing the image of the first page of a past version", () => {
  it("sends nothing while a past version is previewed, and the capture of the live spec once the preview ends (fails when the previewed pages are sent as the image of the first page, or the preview ends without the capture being sent)", async () => {
    await openBoard(3);
    const served = runtime.authFetch.getMockImplementation();
    runtime.authFetch.mockImplementation(async (url, init) => {
      if (url === "/api/mockup/demo/history") {
        return { versions: [{ ...PAST_VERSION, seq: 2 }, PAST_VERSION] };
      }
      if (url === "/api/mockup/demo/history/1") {
        return {
          ...PAST_VERSION,
          spec: {},
          state: mockupState({
            revision: 0,
            firstPageDrawing: "drawing-past",
            pages: overviewPages(3),
          }),
          annotations: [],
        };
      }
      return (await served?.(url, init)) ?? {};
    });
    await click("[data-dms-mockup-history]");
    await click('[data-dms-mockup-version-preview="1"]');
    await measure();
    await bootLive();

    await captureEveryPage(3);
    await flush();

    expect(imageOf("p1")).not.toBeNull();
    expect(runtime.captureUploads).toEqual([]);

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await flush();

    await vi.waitFor(() => expect(runtime.captureUploads).toHaveLength(1));
    expect(runtime.captureUploads[0]?.drawing).toBe("drawing-1");
  });
});

describe("storing the image of the first page drawn with CSS variables the editor has not written", () => {
  it("sends nothing while the previews draw with variables, and the capture without them once they are gone (fails when a draft of the design system is sent as the image of the first page)", async () => {
    await openBoard(3);
    previewVariablesOf(viewer).value = { light: { "--ui-bg": "#fdf6e3" } };
    await flush();
    await captureEveryPage(3);
    await flush();

    expect(imageOf("p1")).not.toBeNull();
    expect(runtime.captureUploads).toEqual([]);

    previewVariablesOf(viewer).value = {};
    await flush();
    await captureEveryPage(3);

    await vi.waitFor(() => expect(runtime.captureUploads).toHaveLength(1));
  });
});

describe("the captures of a page or a mockup that is gone", () => {
  it("releases the capture of a page the spec no longer holds, and no other (fails when a removed page keeps its object URL until the tab closes)", async () => {
    await openBoard(3);
    await captureEveryPage(3);
    const [first, removed, last] = ["p1", "p2", "p3"].map(urlOf);
    expect([first, removed, last].every(Boolean)).toBe(true);

    await viewer.publish(
      "state",
      mockupState({
        revision: 2,
        pages: overviewPages(3).filter((page) => page.id !== "p2"),
      }),
    );

    expect(urls.revoked).toEqual([removed]);
    expect(urlOf("p1")).toBe(first);
    expect(urlOf("p3")).toBe(last);
  });

  it("releases every capture of a mockup whose spec is gone, also those drawn once it is (fails when a mockup deleted through MCP or on disk keeps its object URLs)", async () => {
    await openBoard(3);
    await captureEveryPage(3);
    const drawn = ["p1", "p2", "p3"].map(urlOf);

    await viewer.publish(
      "state",
      mockupState({
        pages: overviewPages(3),
        issues: [
          {
            path: "",
            message: "Whatever the backend words it",
            title: "The spec is not valid JSON",
            hint: "Fix the syntax of the file",
          },
        ],
        specMissing: true,
      }),
    );

    expect(urls.revoked).toHaveLength(drawn.length);
    expect(urls.revoked).toEqual(expect.arrayContaining(drawn));

    await captureEveryPage(3);
    const again = ["p1", "p2", "p3"].map(urlOf);
    expect(again.every(Boolean)).toBe(true);

    viewer.unmount();

    expect(urls.revoked).toEqual(expect.arrayContaining(again));
  });
});
