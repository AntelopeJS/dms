// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearMockupCaptures } from "../layers/dms-ui/app/entries/utils/mockupCaptures";
import {
  flush,
  mockupState,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import {
  mountOverviewViewer,
  overviewDriver,
  overviewPages,
} from "./helpers/mockup-overview";
import { stubObjectUrls } from "./helpers/object-urls";
import { defined } from "./helpers/defined";

let viewer: MountedViewer;
let runtime: MockupRuntime;

const {
  find,
  findAll,
  live,
  spyOn,
  postedTo,
  sayFrom,
  answerCapture,
  bootLive,
  measure,
  click,
  wheel,
} = overviewDriver(() => viewer);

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

async function openBoard(
  count: number,
  pages = overviewPages(count),
): Promise<void> {
  ({ viewer, runtime } = await mountOverviewViewer(
    count,
    [],
    { name: "demo" },
    pages,
  ));
  vi.stubGlobal("fetch", async (url: string) => ({
    blob: async () => urls.created.find((made) => made.url === url)?.image,
  }));
  await measure();
  await bootLive();
}

const frameOf = (page: string) =>
  find(`[data-dms-mockup-overview-frame="${page}"]`);
const imageOf = (page: string) =>
  frameOf(page)?.querySelector<HTMLImageElement>(
    "[data-dms-mockup-overview-capture]",
  ) ?? null;
const placeholderOf = (page: string) =>
  frameOf(page)?.querySelector("[data-dms-mockup-overview-placeholder]") ??
  null;
const iframeOf = (page: string) => live(page)?.querySelector("iframe") ?? null;
const livePages = () =>
  findAll("[data-dms-mockup-overview-slot]").flatMap((slot) => {
    const page = slot.getAttribute("data-dms-mockup-overview-slot");
    return page ? [page] : [];
  });
const webp = (name = "image") => new Blob([name], { type: "image/webp" });
const restAfterMove = async () => {
  await new Promise((resolve) => setTimeout(resolve, 300));
  await flush();
};

/** Has each live frame report its page drawn and its preview answer the capture it is asked for, round after round as the slots move on, until every page has been captured. */
async function captureEveryPage(count: number): Promise<void> {
  for (let round = 0; round < count; round += 1) {
    for (const page of livePages()) {
      await sayFrom(page, { type: "layout", blocks: LAYOUT });
      await answerCapture(page, webp(`${page}-${round}`));
    }
    await bootLive();
  }
}

describe("capturing the pages of the Overview", () => {
  it("has a page drawn live captured, and its frame shows the image its preview answered with, the other frames staying placeholders (fails when the slot never asks for the image, or the frame ignores the answer)", async () => {
    await openBoard(3);
    const posted = spyOn("p2");

    await sayFrom("p2", { type: "layout", blocks: LAYOUT });

    expect(posted).toContainEqual(expect.objectContaining({ type: "capture" }));
    expect(imageOf("p2")).toBeNull();
    expect(placeholderOf("p2")).not.toBeNull();

    await answerCapture("p2", webp());

    expect(imageOf("p2")?.getAttribute("src")).toBe(urls.created[0]?.url);
    expect(imageOf("p2")?.getAttribute("decoding")).toBe("async");
    expect(placeholderOf("p2")).toBeNull();
    expect(imageOf("p1")).toBeNull();
    expect(placeholderOf("p1")).not.toBeNull();
  });

  it("asks for the image of a page only once it is drawn, and only while the camera rests (fails when a slot asks as soon as its preview is ready, or in the middle of a pan)", async () => {
    await openBoard(3);
    const posted = spyOn("p2");
    const asked = () => posted.filter(({ type }) => type === "capture");
    expect(asked()).toHaveLength(0);

    await wheel({ deltaX: 20 });
    await sayFrom("p2", { type: "layout", blocks: LAYOUT });
    expect(asked()).toHaveLength(0);

    await restAfterMove();

    expect(asked()).toHaveLength(1);
  });

  it("keeps the image of every page, so a frame whose page left the live set still shows it and no page is blank (fails when a page that gives up its slot goes back to a placeholder)", async () => {
    await openBoard(12);

    await captureEveryPage(12);

    expect(findAll("[data-dms-mockup-overview-capture]")).toHaveLength(12);
    expect(findAll("[data-dms-mockup-overview-placeholder]")).toHaveLength(0);
    expect(
      findAll("[data-dms-mockup-overview-preview]").length,
    ).toBeLessThanOrEqual(5);
  });
});

describe("the frames of the Overview as pages come and go from the live set", () => {
  it("swaps a page that is picked to a live frame, its image staying under the iframe, which stays invisible until the page is drawn (fails when the image goes at the swap, or the slot shows the page it drew before)", async () => {
    await openBoard(12);
    await captureEveryPage(12);
    const far = defined(
      findAll("[data-dms-mockup-overview-frame]")
        .map((frame) => frame.getAttribute("data-dms-mockup-overview-frame"))
        .find((page) => page && !livePages().includes(page)),
    );
    const image = imageOf(far)?.getAttribute("src");

    await click(`[data-dms-mockup-overview-frame="${far}"]`);
    await bootLive();

    const iframe = iframeOf(far);
    expect(iframe).not.toBeNull();
    expect(iframe?.classList).toContain("invisible");
    expect(iframe?.hasAttribute("data-drawn")).toBe(false);
    expect(imageOf(far)?.getAttribute("src")).toBe(image);

    await sayFrom(far, { type: "layout", blocks: LAYOUT });

    expect(iframeOf(far)?.classList).not.toContain("invisible");
    expect(iframeOf(far)?.hasAttribute("data-drawn")).toBe(true);
    expect(imageOf(far)?.getAttribute("src")).toBe(image);
  });

  it("keeps a slot invisible when the layout it hears answers a render it was handed before (fails when a layout the preview posted for the page it drew before turns the slot visible over the next page)", async () => {
    await openBoard(12);
    await captureEveryPage(12);
    const far = defined(
      findAll("[data-dms-mockup-overview-frame]")
        .map((frame) => frame.getAttribute("data-dms-mockup-overview-frame"))
        .find((page) => page && !livePages().includes(page)),
    );

    await click(`[data-dms-mockup-overview-frame="${far}"]`);
    await bootLive();

    const target = defined(iframeOf(far)?.contentWindow);
    const renders = postedTo(target).messages.flatMap((message) =>
      message.type === "render" ? [message.renderId] : [],
    );
    expect(renders.length).toBeGreaterThan(1);
    const [before, now] = [renders.at(-2), renders.at(-1)];
    expect(iframeOf(far)?.hasAttribute("data-drawn")).toBe(false);

    const stale = { type: "layout" as const, blocks: LAYOUT, renderId: before };
    await sayFrom(far, stale);

    expect(iframeOf(far)?.classList).toContain("invisible");
    expect(iframeOf(far)?.hasAttribute("data-drawn")).toBe(false);

    await sayFrom(far, { ...stale, renderId: now });

    expect(iframeOf(far)?.classList).not.toContain("invisible");
    expect(iframeOf(far)?.getAttribute("data-drawn")).toBe(far);
  });

  it("draws live the pages that come in view once a frame is wide enough to read, their images staying until their frames are drawn (fails when a page in view stays an image at full size, or loses its image while it boots)", async () => {
    await openBoard(12);
    await captureEveryPage(12);
    const before = livePages();

    for (let notch = 0; notch < 5; notch += 1) {
      await wheel({ ctrlKey: true, deltaY: -25, clientX: 600, clientY: 400 });
    }
    await restAfterMove();
    await bootLive();

    const arrived = livePages().filter((page) => !before.includes(page));
    expect(arrived.length).toBeGreaterThan(0);
    for (const page of arrived) {
      expect(iframeOf(page)?.hasAttribute("data-drawn")).toBe(false);
      expect(imageOf(page)).not.toBeNull();
    }
  });
});

describe("keeping the images current", () => {
  it("captures a page again when its own spec changes, and no other page, whatever the sidebar says of the change (fails when every page is captured again, or none)", async () => {
    await openBoard(3);
    await captureEveryPage(3);
    const first = imageOf("p2")?.getAttribute("src");
    const asked = new Map(
      ["p1", "p2", "p3"].map((page) => [page, spyOn(page)] as const),
    );
    const requests = (page: string) =>
      asked.get(page)?.filter(({ type }) => type === "capture").length;

    const pages = overviewPages(3);
    await viewer.publish(
      "state",
      mockupState({
        revision: 2,
        pages: pages.map((page) =>
          page.id === "p2"
            ? {
                ...page,
                title: "Renamed",
                tree: [{ type: "KpiCard", options: { title: "Edited" } }],
              }
            : page,
        ),
      }),
    );
    await measure();
    expect(imageOf("p2")?.hasAttribute("data-stale")).toBe(true);
    expect(imageOf("p2")?.getAttribute("src")).toBe(first);
    await bootLive();
    for (const page of ["p1", "p2", "p3"]) {
      await sayFrom(page, { type: "layout", blocks: LAYOUT });
    }

    expect(requests("p2")).toBe(1);
    expect(requests("p1")).toBe(0);
    expect(requests("p3")).toBe(0);
    await answerCapture("p2", webp("edited"));
    expect(imageOf("p2")?.hasAttribute("data-stale")).toBe(false);
    expect(imageOf("p2")?.getAttribute("src")).not.toBe(first);
    expect(urls.revoked).toContain(first);
  });

  it("does not ask again for a page whose capture failed, and gives its slot to a page that has none (fails when a failing page is captured in a loop or holds its slot)", async () => {
    await openBoard(12);
    const posted = spyOn("p3");
    await sayFrom("p3", { type: "layout", blocks: LAYOUT });
    expect(livePages()).toContain("p3");

    await answerCapture("p3", "The page is still loading");
    await bootLive();
    await restAfterMove();

    expect(posted.filter(({ type }) => type === "capture")).toHaveLength(1);
    expect(imageOf("p3")).toBeNull();
    expect(placeholderOf("p3")).not.toBeNull();
    expect(livePages()).not.toContain("p3");
    expect(livePages()).toHaveLength(5);
  });

  it("asks again for a page whose capture failed once a minute passed (fails when one slow capture leaves the page without an image until its spec changes)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await openBoard(3);
      const posted = spyOn("p2");
      await sayFrom("p2", { type: "layout", blocks: LAYOUT });
      await answerCapture("p2", "The page is still loading");
      await restAfterMove();
      const asked = () =>
        posted.filter(({ type }) => type === "capture").length;
      expect(asked()).toBe(1);

      vi.advanceTimersByTime(60_000);
      await flush();
      await sayFrom("p2", { type: "layout", blocks: LAYOUT });

      expect(asked()).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("drops the answer to a capture asked before its preview was handed another render, and asks again (fails when an answer that may show another drawing is stored as the page's image)", async () => {
    await openBoard(3);
    const posted = spyOn("p2");
    await sayFrom("p2", { type: "layout", blocks: LAYOUT });
    const asked = () => posted.filter(({ type }) => type === "capture").length;
    expect(asked()).toBe(1);

    await viewer.publish(
      "state",
      mockupState({
        revision: 2,
        pages: overviewPages(3).map((page) =>
          page.id === "p3" ? { ...page, title: "Renamed" } : page,
        ),
      }),
    );
    await sayFrom("p2", { type: "layout", blocks: LAYOUT });
    await answerCapture("p2", webp("late"));

    expect(imageOf("p2")).toBeNull();
    expect(asked()).toBe(2);

    await answerCapture("p2", webp("current"));
    expect(imageOf("p2")).not.toBeNull();
  });
});

describe("a viewer built again", () => {
  it("lays out each captured page at the height it was captured at, with no page live (fails when a reopened Overview cuts every image at the floor height)", async () => {
    await openBoard(12);
    for (let round = 0; round < 12; round += 1) {
      for (const page of livePages()) {
        await sayFrom(page, { type: "resize", height: 2400 });
        await sayFrom(page, { type: "layout", blocks: LAYOUT });
        await answerCapture(page, webp(page));
      }
      await bootLive();
    }
    const pages = findAll("[data-dms-mockup-overview-frame]").map(
      (frame) => frame.getAttribute("data-dms-mockup-overview-frame") ?? "",
    );
    const heights = () =>
      pages.map((page) => frameOf(page)?.getAttribute("style") ?? "");
    const before = heights();
    expect(before.every((style) => style.includes("height: 2400px"))).toBe(
      true,
    );

    viewer.unmount();
    ({ viewer } = await mountOverviewViewer(12, [], { name: "demo" }));
    await measure();

    expect(livePages()).toHaveLength(0);
    expect(heights()).toEqual(before);
  });
});

describe("storing the image of the first page", () => {
  const sentPages = () => runtime.captureUploads.map(({ page }) => page);
  const sentImages = () =>
    runtime.captureUploads.map(({ image }) =>
      image instanceof Blob ? image : undefined,
    );

  it("sends the capture of the first page and of no other page (fails when every captured page is sent, or none)", async () => {
    await openBoard(3);

    await captureEveryPage(3);
    await vi.waitFor(() => expect(sentPages()).toEqual(["p1"]));

    expect(await sentImages()[0]?.text()).toMatch(/^p1-/);
  });

  it("sends it once, and again when the first page is drawn differently (fails when the same capture is sent on each change of the board, or a recapture is never sent)", async () => {
    await openBoard(3);
    await captureEveryPage(3);
    await viewer.publish(
      "state",
      mockupState({
        revision: 2,
        pages: overviewPages(3).map((page) =>
          page.id === "p3" ? { ...page, title: "Renamed" } : page,
        ),
      }),
    );
    await flush();
    expect(sentPages()).toEqual(["p1"]);

    await viewer.publish(
      "state",
      mockupState({
        revision: 3,
        pages: overviewPages(3).map((page) =>
          page.id === "p1"
            ? {
                ...page,
                tree: [{ type: "KpiCard", options: { title: "Edited" } }],
              }
            : page,
        ),
      }),
    );
    await measure();
    await bootLive();
    await sayFrom("p1", { type: "layout", blocks: LAYOUT });
    await answerCapture("p1", webp("edited"));
    await vi.waitFor(() => expect(sentPages()).toEqual(["p1", "p1"]));

    expect(sentPages()).toEqual(["p1", "p1"]);
    expect(await sentImages()[1]?.text()).toBe("edited");
  });

  it("sends the drawing the spec held, and the same image again when only that drawing moves (fails when the server is not told what the image shows, or a spec edit that leaves the page's key alone is never sent)", async () => {
    await openBoard(3);
    await captureEveryPage(3);
    await vi.waitFor(() => expect(sentPages()).toEqual(["p1"]));
    expect(runtime.captureUploads[0]?.drawing).toBe("drawing-1");

    await viewer.publish(
      "state",
      mockupState({
        revision: 2,
        firstPageDrawing: "drawing-2",
        pages: overviewPages(3),
      }),
    );
    await flush();

    await vi.waitFor(() => expect(sentPages()).toEqual(["p1", "p1"]));
    expect(runtime.captureUploads[1]?.drawing).toBe("drawing-2");
  });

  it("sends a captured page that a reorder makes first, and the old first page when it returns (fails when only a new capture is sent, or a page sent once is never sent again after another took its place)", async () => {
    await openBoard(3);
    await captureEveryPage(3);
    const reorder = async (revision: number, ids: string[]) => {
      const pages = overviewPages(3);
      await viewer.publish(
        "state",
        mockupState({
          revision,
          pages: ids.flatMap((id) => pages.filter((page) => page.id === id)),
        }),
      );
      await flush();
    };

    await reorder(2, ["p3", "p1", "p2"]);
    await vi.waitFor(() => expect(sentPages()).toHaveLength(2));
    expect(sentPages()).toEqual(["p1", "p3"]);

    await reorder(3, ["p1", "p2", "p3"]);
    await vi.waitFor(() => expect(sentPages()).toHaveLength(3));
    expect(sentPages()).toEqual(["p1", "p3", "p1"]);
  });

  it("never sends a first page drawn with real rows, which `mockups/` would keep in git and hand the AI (fails when a page converted from a live page is sent as it was drawn)", async () => {
    const pages = overviewPages(3).map((page) =>
      page.id === "p1"
        ? { ...page, realTree: page.tree, livePage: { ref: "/orders" } }
        : page,
    );
    await openBoard(3, pages);

    await captureEveryPage(3);
    await flush();

    expect(imageOf("p1")).not.toBeNull();
    expect(sentPages()).toEqual([]);
  });

  it("ignores a failed upload: no toast, and the board keeps its image (fails when a failure is shown to the developer or drops the capture)", async () => {
    await openBoard(3);
    runtime.authFetch.mockRejectedValueOnce(new Error("offline"));

    await captureEveryPage(3);

    expect(runtime.toasts).toEqual([]);
    expect(imageOf("p1")).not.toBeNull();
  });
});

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
    await click('[data-dms-mockup-version="1"]');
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

describe("the captures of a page or a mockup that is gone", () => {
  const urlOf = (page: string) => imageOf(page)?.getAttribute("src");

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
        issues: [{ path: "", message: "Whatever the backend words it" }],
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
