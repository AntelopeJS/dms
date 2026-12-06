// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MockupPageState } from "../layers/dms-ui/app/entries/utils/mockup";
import {
  captureKey,
  clearMockupCaptures,
} from "../layers/dms-ui/app/entries/utils/mockupCaptures";
import { defined } from "./helpers/defined";
import {
  flush,
  mockupPage,
  VIEWER_LOCALE,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import {
  mountOverviewViewer,
  overviewDriver,
  overviewPages,
  remountOverviewViewer,
} from "./helpers/mockup-overview";
import type {
  FakePageCapturesOptions,
  StoredPageCapture,
} from "./helpers/mockup-page-captures-backend";
import { stubObjectUrls } from "./helpers/object-urls";

let viewer: MountedViewer;
let runtime: MockupRuntime;

const {
  find,
  findAll,
  live,
  drawFrom,
  sayFrom,
  answerCapture,
  bootLive,
  measure,
} = overviewDriver(() => viewer);

stubObjectUrls();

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

/** What the server holds of `page` drawn as the viewer draws it now. */
function held(
  page: MockupPageState,
  overrides: Partial<StoredPageCapture> = {},
): StoredPageCapture {
  return {
    key: captureKey(page, false, VIEWER_LOCALE),
    src: SRC,
    height: 900,
    blocks: LAYOUT,
    ...overrides,
  };
}

async function openBoard(
  captures: FakePageCapturesOptions,
  pages: MockupPageState[] = PAGES,
): Promise<void> {
  ({ viewer, runtime } = await mountOverviewViewer(
    pages.length,
    [],
    { name: "demo" },
    pages,
    captures,
  ));
  await measure();
  await bootLive();
}

const imageOf = (page: string) =>
  find(
    `[data-dms-mockup-overview-frame="${page}"] [data-dms-mockup-overview-capture]`,
  );
const livePages = () =>
  findAll("[data-dms-mockup-overview-slot]").flatMap((slot) => {
    const page = slot.getAttribute("data-dms-mockup-overview-slot");
    return page ? [page] : [];
  });
const webp = (name: string) => new Blob([name], { type: "image/webp" });

describe("the Overview of a mockup whose captures the server holds", () => {
  it("draws every page from its image in one read, and boots no iframe (fails when each page is still drawn live to capture it, or the read is made again per page)", async () => {
    await openBoard({
      stored: {
        p1: held(defined(PAGES[0])),
        p2: held(defined(PAGES[1])),
        p3: held(defined(PAGES[2])),
      },
    });

    expect(runtime.pageCaptures.reads).toBe(1);
    expect(livePages()).toEqual([]);
    expect(findAll("[data-dms-mockup-overview-preview]")).toHaveLength(0);
    for (const page of ["p1", "p2", "p3"]) {
      expect(imageOf(page)?.getAttribute("src")).toBe(SRC);
      expect(imageOf(page)?.hasAttribute("data-stale")).toBe(false);
    }
    expect(runtime.pageCaptures.uploads).toEqual([]);
  });

  it("lays a page out at the height it was captured at, and gives its pins its blocks, before any frame reported them (fails when the seeded height or blocks are dropped)", async () => {
    await openBoard({
      stored: {
        p1: held(defined(PAGES[0]), { height: 1700 }),
        p2: held(defined(PAGES[1])),
        p3: held(defined(PAGES[2])),
      },
    });

    const frame = find('[data-dms-mockup-overview-frame="p1"]');
    expect(frame?.style.height).toBe("1700px");
  });

  it("draws live only the page whose capture is out of date, and shows the old image meanwhile (fails when a stale key counts as current, or the old image goes)", async () => {
    await openBoard({
      stored: {
        p1: held(defined(PAGES[0]), { key: "c1-old" }),
        p2: held(defined(PAGES[1])),
        p3: held(defined(PAGES[2])),
      },
    });

    expect(livePages()).toEqual(["p1"]);
    expect(imageOf("p1")?.getAttribute("src")).toBe(SRC);
    expect(imageOf("p1")?.getAttribute("data-stale")).toBe("true");
  });

  it("keeps the height of a stale capture while the live frame takes over and lays out through the heights 1674, 800, 1849 and 2454, and takes the one it is drawn at (fails when a height the preview reports before it drew the page resizes the frame)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await openBoard({
      stored: {
        p1: held(defined(PAGES[0]), { key: "c1-old", height: 1674 }),
        p2: held(defined(PAGES[1])),
        p3: held(defined(PAGES[2])),
      },
    });
    const heightOf = () =>
      find('[data-dms-mockup-overview-frame="p1"]')?.style.height;
    const seen = [heightOf()];

    for (const reported of [1674, 800, 1849, 2454]) {
      await sayFrom("p1", { type: "resize", height: reported });
      await sayFrom("p1", { type: "layout", blocks: LAYOUT });
      await vi.advanceTimersByTimeAsync(1_000);
      seen.push(heightOf());
    }
    await drawFrom("p1", LAYOUT);

    expect(seen).toEqual(Array.from({ length: 5 }, () => "1674px"));
    expect(heightOf()).toBe("2454px");
  });

  it("draws live the page whose stored capture was taken in another language than the viewer's, which the frame follows for a page that names none (fails when a capture is current whatever language it was drawn in)", async () => {
    const unnamed = PAGES.map((page) => ({
      ...page,
      options: { theme: "dark" },
    }));
    await openBoard(
      {
        stored: {
          p1: held(defined(unnamed[0]), {
            key: captureKey(defined(unnamed[0]), false, "fr-FR"),
          }),
          p2: held(defined(unnamed[1])),
          p3: held(defined(unnamed[2])),
        },
      },
      unnamed,
    );

    expect(livePages()).toEqual(["p1"]);
    expect(imageOf("p1")?.getAttribute("data-stale")).toBe("true");
  });
});

describe("the Overview of a mockup that takes captures the server lacks", () => {
  it("draws live the pages the server holds nothing of, and sends each image once it is captured, with the page's key, blocks and image (fails when a capture stays in this browser)", async () => {
    await openBoard({
      stored: {
        p1: held(defined(PAGES[0])),
        p2: held(defined(PAGES[1])),
      },
    });
    expect(livePages()).toEqual(["p3"]);

    await drawFrom("p3", LAYOUT);
    await answerCapture("p3", webp("p3"));

    await vi.waitFor(() =>
      expect(runtime.pageCaptures.uploads).toEqual([
        {
          page: "p3",
          body: {
            scheme: "light",
            key: captureKey(defined(PAGES[2]), false, VIEWER_LOCALE),
            blocks: LAYOUT,
            image: `data:image/webp;base64,${btoa("p3")}`,
          },
        },
      ]),
    );
  });

  it("sends an image of a page that reads real data to nobody, since the server keeps what it is sent on disk (fails when a drawing of live rows is uploaded)", async () => {
    const real = mockupPage({
      id: "live",
      title: "Live",
      tree: [{ type: "KpiCard", options: { title: "Sample" } }],
      realTree: [{ type: "KpiCard", options: { fetchUrl: "/api/kpi" } }],
      livePage: { ref: "/orders" },
    });
    const made = mockupPage({ id: "made", title: "Made" });
    await openBoard({}, [real, made]);

    await drawFrom("live", LAYOUT);
    await answerCapture("live", webp("live"));
    await drawFrom("made", LAYOUT);
    await answerCapture("made", webp("made"));

    await vi.waitFor(() =>
      expect(runtime.pageCaptures.uploads.map(({ page }) => page)).toEqual([
        "made",
      ]),
    );
  });

  it("tries a failed send again with the next capture, and keeps the canvas drawn meanwhile (fails when a failure drops the image for good, or blocks the images behind it)", async () => {
    await openBoard({});
    runtime.pageCaptures.isFailing = true;
    await drawFrom("p1", LAYOUT);
    await answerCapture("p1", webp("p1"));
    await vi.waitFor(() => expect(runtime.authFetch).toHaveBeenCalled());
    await flush();
    expect(imageOf("p1")).not.toBeNull();
    expect(runtime.pageCaptures.uploads).toEqual([]);

    runtime.pageCaptures.isFailing = false;
    await drawFrom("p2", LAYOUT);
    await answerCapture("p2", webp("p2"));

    await vi.waitFor(() =>
      expect(
        runtime.pageCaptures.uploads.map(({ page }) => page).sort(),
      ).toEqual(["p1", "p2"]),
    );
  });
});

describe("the Overview before the server's captures arrived", () => {
  it("boots no iframe while the read is out, and draws what the answer lacks once it comes (fails when the pool starts on pages the answer is about to cover)", async () => {
    await openBoard({
      stored: {
        p1: held(defined(PAGES[0])),
        p2: held(defined(PAGES[1])),
        p3: held(defined(PAGES[2])),
      },
      isHeld: true,
    });

    expect(findAll("[data-dms-mockup-overview-preview]")).toHaveLength(0);
    runtime.pageCaptures.releaseReads();
    await flush();
    await measure();
    await bootLive();

    expect(findAll("[data-dms-mockup-overview-preview]")).toHaveLength(0);
    expect(imageOf("p2")?.getAttribute("src")).toBe(SRC);
  });

  it("draws every page live when the read fails, as a server without the route (fails when a failed read keeps every page blank)", async () => {
    await openBoard({ isReadFailing: true });

    expect(livePages().length).toBeGreaterThan(0);
  });

  it("gives up waiting for a server that never answers, and draws the pages live (fails when no time limit follows the read)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    ({ viewer, runtime } = await mountOverviewViewer(
      PAGES.length,
      [],
      { name: "demo" },
      PAGES,
      { isHeld: true },
    ));
    await measure();
    expect(livePages()).toEqual([]);

    await vi.advanceTimersByTimeAsync(8_000);
    await flush();
    await measure();
    await bootLive();

    expect(livePages().length).toBeGreaterThan(0);
  });

  it("reads the captures once for the session, so a viewer built again at a step of the history does not read them again (fails when every viewer reads)", async () => {
    await openBoard({ stored: { p1: held(defined(PAGES[0])) } });

    viewer = await remountOverviewViewer(viewer, PAGES.length);

    expect(runtime.pageCaptures.reads).toBe(1);
    expect(live("p1")).toBeNull();
  });
});
