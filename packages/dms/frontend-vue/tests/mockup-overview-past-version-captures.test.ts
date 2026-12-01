// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearMockupCaptures } from "../layers/dms-ui/app/entries/utils/mockupCaptures";
import {
  flush,
  mockupPage,
  mockupState,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import {
  mountOverviewViewer,
  overviewDriver,
  overviewPages,
} from "./helpers/mockup-overview";
import { defined } from "./helpers/defined";
import type { FakeRequest } from "./helpers/mockup-notes-backend";
import { stubObjectUrls } from "./helpers/object-urls";

let viewer: MountedViewer;
let runtime: MockupRuntime;

const { find, sayFrom, answerCapture, bootLive, measure } = overviewDriver(
  () => viewer,
);

stubObjectUrls();

afterEach(() => {
  viewer.unmount();
  clearMockupCaptures("demo");
  vi.unstubAllGlobals();
});

const HISTORY_URL = "/api/mockup/demo/history";
const LAYOUT = [
  { path: "block-0", rect: { x: 0, y: 100, width: 400, height: 200 } },
];
const PAGES = overviewPages(2);
const webp = (name: string) => new Blob([name], { type: "image/webp" });
const settle = () => new Promise((resolve) => setTimeout(resolve, 60));

const PAST = mockupState({
  revision: 0,
  pages: PAGES.map((page) =>
    mockupPage({
      ...page,
      tree: [{ type: "KpiCard", options: { title: `Then ${page.id}` } }],
    }),
  ),
});

const version = (seq: number, summary: string) => ({
  seq,
  by: "disk",
  comments: 0,
  summary,
  at: new Date().toISOString(),
});

/** Has the fake backend answer the history routes besides what the viewer reads on mount: version 2 is the mockup as it is, and version 1 a past one. */
function serveHistory(): void {
  const mount: (url: string, init?: FakeRequest) => Promise<object> = defined(
    runtime.authFetch.getMockImplementation(),
  );
  runtime.authFetch.mockImplementation(
    async (url: string, init?: FakeRequest) => {
      if (url === HISTORY_URL) {
        return { versions: [version(2, "Changed"), version(1, "Created")] };
      }
      if (url.endsWith("/history/1")) {
        return {
          ...version(1, "Created"),
          spec: {},
          state: PAST,
          annotations: [],
        };
      }
      return mount(url, init);
    },
  );
}

async function click(selector: string): Promise<void> {
  await vi.waitFor(() => expect(find(selector)).not.toBeNull());
  find(selector)?.click();
  await flush();
}

async function previewPastVersion(): Promise<void> {
  await click("[data-dms-mockup-history]");
  await click('[data-dms-mockup-version="1"]');
  await vi.waitFor(() =>
    expect(find("[data-dms-mockup-version-banner]")).not.toBeNull(),
  );
}

/** Has every live frame draw its page and hand over its image. */
async function captureLivePages(): Promise<void> {
  await bootLive();
  for (const page of ["p1", "p2"]) {
    await sayFrom(page, { type: "layout", blocks: LAYOUT });
    await answerCapture(page, webp(page));
  }
}

async function openBoard(): Promise<void> {
  ({ viewer, runtime } = await mountOverviewViewer(
    PAGES.length,
    [],
    { name: "demo" },
    PAGES,
    {},
  ));
  await measure();
  await bootLive();
  serveHistory();
}

describe("the Overview of a past version of the mockup", () => {
  it("sends no capture to the server while the version shows, which would replace the current page's image under the same page id (fails when a past version's images are sent as the current ones)", async () => {
    await openBoard();
    await previewPastVersion();

    await captureLivePages();
    await settle();

    expect(runtime.pageCaptures.uploads).toEqual([]);
    expect(runtime.captureUploads).toEqual([]);
  });

  it("sends the captures of the current pages again once the viewer goes back to them (fails when a version previewed once stops every upload)", async () => {
    await openBoard();
    await previewPastVersion();
    await captureLivePages();
    await click("[data-dms-mockup-back-to-current]");

    await captureLivePages();

    await vi.waitFor(() =>
      expect(
        runtime.pageCaptures.uploads.map(({ page }) => page).sort(),
      ).toEqual(["p1", "p2"]),
    );
  });
});
