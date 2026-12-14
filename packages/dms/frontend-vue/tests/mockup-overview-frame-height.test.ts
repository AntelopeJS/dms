// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { designApplied } from "../layers/dms-ui/app/entries/utils/designRevision";
import type { MockupPageState } from "../layers/dms-ui/app/entries/utils/mockup";
import {
  captureKey,
  clearMockupCaptures,
} from "../layers/dms-ui/app/entries/utils/mockupCaptures";
import { PREVIEW_POST_MAX_WAIT_MS } from "../layers/dms-ui/app/entries/composables/block-preview/useMockupWorkbench";
import { defined } from "./helpers/defined";
import { merged } from "./helpers/mockup-design-backend";
import { fakeFingerprint } from "./helpers/mockup-design-fingerprint";
import {
  flush,
  VIEWER_LOCALE,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import {
  mountOverviewViewer,
  overviewDriver,
  overviewPages,
} from "./helpers/mockup-overview";
import type { StoredPageCapture } from "./helpers/mockup-page-captures-backend";
import { stubObjectUrls } from "./helpers/object-urls";

let viewer: MountedViewer;
let runtime: MockupRuntime;

const {
  find,
  findAll,
  spyOn,
  drawFrom,
  sayFrom,
  answerCapture,
  bootLive,
  measure,
  wheel,
  frameRect,
} = overviewDriver(() => viewer);

const urls = stubObjectUrls();

afterEach(() => {
  viewer.unmount();
  clearMockupCaptures("demo");
  vi.unstubAllGlobals();
});

const LAYOUT = [
  { path: "block-0", rect: { x: 0, y: 100, width: 400, height: 200 } },
];
const SRC = "data:image/webp;base64,AAAA";
const STORED_HEIGHT = 900;
const LIVE_HEIGHT = 1300;

const imageOf = (page: string) =>
  find(
    `[data-dms-mockup-overview-frame="${page}"] [data-dms-mockup-overview-capture]`,
  );
const livePages = () =>
  findAll("[data-dms-mockup-overview-slot]").flatMap((slot) => {
    const page = slot.getAttribute("data-dms-mockup-overview-slot");
    return page ? [page] : [];
  });

/** The key of `page` drawn with the design at `version`, in light. */
function keyAt(page: MockupPageState | undefined, version: number): string {
  return captureKey(
    defined(page),
    VIEWER_LOCALE,
    { fingerprint: fakeFingerprint(version), variables: {} },
    "light",
  );
}

async function openBoard(
  pages: MockupPageState[],
  stored: Record<string, StoredPageCapture> = {},
): Promise<void> {
  ({ viewer, runtime } = await mountOverviewViewer(
    pages.length,
    [],
    { name: "demo" },
    pages,
    { stored },
  ));
  vi.stubGlobal("fetch", async (url: string) => ({
    blob: async () => urls.created.find((made) => made.url === url)?.image,
  }));
  await measure();
  await bootLive();
}

async function settle(): Promise<void> {
  for (let round = 0; round < 5; round += 1) await flush();
}

/** Clicks a segment of the top bar's switch: the Diagramme, or the Design system tab. */
async function switchTo(segment: "view_pages" | "mode_design"): Promise<void> {
  defined(
    find(`[data-dms-mockup-mode-switch] [aria-label="dms.mockup.${segment}"]`),
  ).click();
  await settle();
}

describe("the height of a frame of the Overview", () => {
  it("is the height of the picture it shows: the live page while it is drawn live, the stored image once its live frame left it (fails when the frame keeps the live height over an image of another height, which cuts the image or leaves an empty band under it)", async () => {
    const pages = overviewPages(12);
    const stored = Object.fromEntries(
      pages.map((page) => [
        page.id,
        { key: keyAt(page, 0), src: SRC, height: STORED_HEIGHT, blocks: [] },
      ]),
    );
    await openBoard(pages, stored);
    const drawn: string[] = [];
    for (const page of livePages()) {
      if (!livePages().includes(page)) continue;
      await sayFrom(page, { type: "resize", height: LIVE_HEIGHT });
      await drawFrom(page, LAYOUT);
      expect(frameRect(page).height).toBe(LIVE_HEIGHT);
      drawn.push(page);
    }

    await wheel({ deltaX: 900 });
    await new Promise((resolve) => setTimeout(resolve, 300));
    await settle();
    const left = drawn.filter((page) => !livePages().includes(page));
    expect(left.length).toBeGreaterThan(0);

    for (const page of left) {
      expect(imageOf(page)?.getAttribute("src")).toBe(SRC);
      expect(frameRect(page).height).toBe(STORED_HEIGHT);
    }
  });
});

describe("the live frames of the Overview while the Design system tab hides it", () => {
  it("draw, report and capture nothing until the Diagramme shows again (fails when a hidden frame redraws its page in a document of no size, so its capture fails and its 800 px minimum becomes the frame's height)", async () => {
    const pages = overviewPages(2);
    await openBoard(pages);
    for (const page of livePages()) {
      await sayFrom(page, { type: "resize", height: LIVE_HEIGHT });
      await drawFrom(page, LAYOUT);
      await answerCapture(page, new Blob([page], { type: "image/webp" }));
    }
    const posted = spyOn("p1");

    await switchTo("mode_design");
    runtime.design.document = merged(runtime.design.document, {
      action: "Use a green primary colour",
      tokens: {
        light: { color: { primary: { $type: "color", $value: "#30a050" } } },
      },
    });
    runtime.design.version += 1;
    designApplied();
    await new Promise((resolve) =>
      setTimeout(resolve, PREVIEW_POST_MAX_WAIT_MS),
    );
    await settle();
    await sayFrom("p1", { type: "resize", height: 800 });

    expect(posted.filter(({ type }) => type === "render")).toEqual([]);
    expect(posted.filter(({ type }) => type === "capture")).toEqual([]);
    expect(frameRect("p1").height).toBe(LIVE_HEIGHT);

    await switchTo("view_pages");
    await vi.waitFor(() =>
      expect(posted.some(({ type }) => type === "render")).toBe(true),
    );
  });
});
