// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  designApplied,
  designSystemChanged,
} from "../layers/dms-ui/app/entries/utils/designRevision";
import type { MockupPageState } from "../layers/dms-ui/app/entries/utils/mockup";
import { clearMockupCaptures } from "../layers/dms-ui/app/entries/utils/mockupCaptures";
import { defined } from "./helpers/defined";
import { merged } from "./helpers/mockup-design-backend";
import { fakeFingerprint } from "./helpers/mockup-design-fingerprint";
import { designModeDriver } from "./helpers/mockup-design-mode";
import {
  flush,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { settle, waitPosts as afterPreviewWait } from "./helpers/mockup-waits";
import {
  keyAt,
  LAYOUT,
  mountOverviewViewer,
  overviewDriver,
  overviewPages,
  VIEWPORT,
} from "./helpers/mockup-overview";
import type { StoredPageCapture } from "./helpers/mockup-page-captures-backend";
import { stubObjectUrls } from "./helpers/object-urls";

let viewer: MountedViewer;
let runtime: MockupRuntime;

const {
  find,
  imageOf,
  livePages,
  spyOn,
  drawFrom,
  answerCapture,
  bootLive,
  measure,
  wheel,
  isInView,
  frameRect,
  onScreen,
} = overviewDriver(() => viewer);

const { openDesign, typeColor } = designModeDriver(() => viewer.host);

stubObjectUrls();

afterEach(() => {
  viewer.unmount();
  clearMockupCaptures("demo");
  vi.unstubAllGlobals();
});

const SRC = "data:image/webp;base64,AAAA";
const webp = (name: string) => new Blob([name], { type: "image/webp" });

const markerOf = (page: string) =>
  find(`[data-dms-mockup-overview-stale="${page}"]`);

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
  await measure();
  await bootLive();
}

/** Has every live frame say it drew its page, and answer the capture it is asked for. */
async function captureLive(round: string): Promise<void> {
  for (const page of livePages()) {
    await drawFrom(page, LAYOUT);
    await answerCapture(page, webp(`${page}-${round}`));
  }
}

/** Has the development server report that the stylesheet holds the design `design/` holds now, as it does after any write to it. */
async function designStylesheetApplied(): Promise<void> {
  designApplied();
  await settle();
  await afterPreviewWait();
}

async function openPagesMode(): Promise<void> {
  defined(
    find('[data-dms-mockup-mode-switch] [aria-label="dms.mockup.view_pages"]'),
  ).click();
  await settle();
}

/** Writes the seed colour `hex` in the Design system mode: typed in the seed field, applied, and confirmed in the dialog that shows the colours it changes. */
async function writeSeed(hex: string): Promise<void> {
  await openDesign();
  await typeColor("[data-dms-design-seed]", hex);
  find("[data-dms-design-seed-apply]")?.click();
  await settle();
  find("[data-dms-design-seed-confirm]")?.click();
  await settle();
  await openPagesMode();
}

/** Whether no part of the frame of `page` is on the screen. */
function isOffScreen(page: string): boolean {
  const { width, height } = frameRect(page);
  const topLeft = onScreen(page, { x: 0, y: 0 });
  const bottomRight = onScreen(page, { x: width, y: height });
  return (
    bottomRight.x < 0 ||
    bottomRight.y < 0 ||
    topLeft.x > VIEWPORT.width ||
    topLeft.y > VIEWPORT.height
  );
}

describe("the captures of the Overview once the design system changes", () => {
  it("captures the pages again under a new key once the editor writes the design, and sends the first page's image with the design it was drawn with (fails when the key leaves out the written design, so the image of the old colours stays current once the stylesheet holds the new ones)", async () => {
    const pages = overviewPages(2);
    await openBoard(pages);
    await captureLive("before");
    await vi.waitFor(() =>
      expect(runtime.pageCaptures.uploads).toHaveLength(2),
    );
    expect(runtime.pageCaptures.uploads.map(({ body }) => body.key)).toEqual(
      pages.map((page) => keyAt(page, 1)),
    );

    await writeSeed("#d03030");
    await designStylesheetApplied();
    expect(runtime.design.version).toBe(2);
    const asked = spyOn("p1");
    await captureLive("after");

    expect(asked).toContainEqual(expect.objectContaining({ type: "capture" }));
    await vi.waitFor(() =>
      expect(
        runtime.pageCaptures.uploads.map(({ page, body }) => [page, body.key]),
      ).toEqual(
        expect.arrayContaining([
          ["p1", keyAt(pages[0], 2)],
          ["p2", keyAt(pages[1], 2)],
        ]),
      ),
    );
    await vi.waitFor(() =>
      expect(runtime.captureUploads.at(-1)?.design).toBe(fakeFingerprint(2)),
    );
    expect(markerOf("p1")).toBeNull();
  });

  it("captures the pages again once the editor writes the mockup's design system, whose variables move the key while the stylesheet that draws them keeps its fingerprint, and sends the first page's image with that fingerprint (fails when a frame skips the redraw for a key that moved with its variables, so it never asks for the image of the new key)", async () => {
    const pages = overviewPages(2);
    await openBoard(pages);
    await captureLive("before");
    await vi.waitFor(() =>
      expect(runtime.pageCaptures.uploads).toHaveLength(2),
    );
    const before = runtime.pageCaptures.uploads.map(({ body }) => body.key);

    await writeSeed("#d03030");
    await afterPreviewWait();
    await captureLive("after");

    await vi.waitFor(() =>
      expect(runtime.pageCaptures.uploads.length).toBeGreaterThanOrEqual(4),
    );
    const keysOf = (page: string) =>
      runtime.pageCaptures.uploads
        .filter((upload) => upload.page === page)
        .map(({ body }) => body.key);
    for (const [index, page] of ["p1", "p2"].entries()) {
      expect(keysOf(page)).toHaveLength(2);
      expect(keysOf(page).at(-1)).not.toBe(before[index]);
    }
    await vi.waitFor(() =>
      expect(runtime.captureUploads.at(-1)?.design).toBe(fakeFingerprint(1)),
    );
    expect(markerOf("p1")).toBeNull();
  });

  it("captures the pages again once design/ changes outside the editor, as the assistant or a pull changes it, and marks each old image until then (fails when the editor keeps the design it read first)", async () => {
    const pages = overviewPages(2);
    await openBoard(pages);
    await captureLive("before");
    expect(markerOf("p1")).toBeNull();

    runtime.design.document = merged(runtime.design.document, {
      action: "Use a green primary colour",
      tokens: {
        light: { color: { primary: { $type: "color", $value: "#30a050" } } },
      },
    });
    runtime.design.version += 1;
    await designStylesheetApplied();

    expect(imageOf("p1")?.getAttribute("data-stale")).toBe("true");
    expect(markerOf("p1")?.textContent).toContain("dms.mockup.overview_stale");
    await captureLive("after");

    await vi.waitFor(() =>
      expect(
        runtime.pageCaptures.uploads.map(({ page, body }) => [page, body.key]),
      ).toContainEqual(["p1", keyAt(pages[0], 2)]),
    );
    expect(markerOf("p1")).toBeNull();
    expect(imageOf("p1")?.hasAttribute("data-stale")).toBe(false);
  });

  it("draws live the pages on the screen whose stored image another design drew, and leaves the pages out of view marked with their old image, never handing them a slot until they come into view (fails when a design change recaptures every page of the mockup at once, or shows an old image as current)", async () => {
    const pages = overviewPages(12);
    const stored = Object.fromEntries(
      pages.map((page) => [
        page.id,
        { key: keyAt(page, 0), src: SRC, height: 900, blocks: LAYOUT },
      ]),
    );
    await openBoard(pages, stored);
    for (const page of pages) {
      expect(imageOf(page.id)?.getAttribute("src")).toBe(SRC);
      expect(markerOf(page.id)).not.toBeNull();
    }
    await wheel({ deltaX: 900 });
    await new Promise((resolve) => setTimeout(resolve, 300));
    await flush();
    const ids = pages.map(({ id }) => id);
    const inView = ids.filter((id) => isInView(id));
    const held = livePages();
    const offScreen = ids.filter((id) => isOffScreen(id) && !held.includes(id));
    expect(inView.length).toBeGreaterThan(0);
    expect(offScreen.length).toBeGreaterThan(0);

    for (let round = 0; round < 4; round += 1) {
      await captureLive(`round-${round}`);
      await bootLive();
      for (const page of offScreen) expect(livePages()).not.toContain(page);
    }

    for (const page of inView) expect(markerOf(page)).toBeNull();
    for (const page of offScreen) expect(markerOf(page)).not.toBeNull();
  });
});

describe("the captures of the Overview once the system the mockup uses changes outside the editor", () => {
  it("re-reads the system written outside the editor, as the assistant's design_update does, and captures the pages again under new keys, marking each old image until then; another system's change leaves the editor as it is (fails when the editor reloads on any system's change, or on none, so it keeps its keys)", async () => {
    const pages = overviewPages(2);
    await openBoard(pages);
    await captureLive("before");
    await vi.waitFor(() =>
      expect(runtime.pageCaptures.uploads).toHaveLength(2),
    );
    const before = runtime.pageCaptures.uploads.map(({ body }) => body.key);
    expect(markerOf("p1")).toBeNull();

    runtime.design.version += 1;
    designSystemChanged("other");
    await afterPreviewWait();
    expect(markerOf("p1")).toBeNull();

    designSystemChanged("default");
    await afterPreviewWait();
    expect(imageOf("p1")?.getAttribute("data-stale")).toBe("true");
    expect(markerOf("p1")?.textContent).toContain("dms.mockup.overview_stale");
    await captureLive("after");

    await vi.waitFor(() =>
      expect(runtime.pageCaptures.uploads).toHaveLength(4),
    );
    const after = runtime.pageCaptures.uploads
      .slice(2)
      .map(({ body }) => body.key);
    expect(after).toHaveLength(2);
    after.forEach((key, index) => expect(key).not.toBe(before[index]));
    await vi.waitFor(() =>
      expect(runtime.captureUploads.at(-1)?.design).toBe(fakeFingerprint(2)),
    );
    expect(markerOf("p1")).toBeNull();
  });
});

describe("the captures of the Overview when the design changes before the first draw answers", () => {
  it("captures each page under the key of the design its frame draws (fails when a slot moves its key only once it was drawn, so an answer to the first draw carries a key the board no longer wants and no image is sent)", async () => {
    await openBoard(overviewPages(2));

    await writeSeed("#d03030");
    await afterPreviewWait();
    await captureLive("first");

    await vi.waitFor(() =>
      expect(runtime.pageCaptures.uploads.map(({ page }) => page)).toEqual(
        expect.arrayContaining(["p1", "p2"]),
      ),
    );
    expect(markerOf("p1")).toBeNull();
  });
});
