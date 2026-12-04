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
} from "./helpers/mockup-overview";
import type {
  FakePageCapturesOptions,
  StoredPageCapture,
} from "./helpers/mockup-page-captures-backend";
import { stubObjectUrls } from "./helpers/object-urls";

let viewer: MountedViewer;
let runtime: MockupRuntime;

const { find, findAll, drawFrom, answerCapture, bootLive, measure } =
  overviewDriver(() => viewer);

stubObjectUrls();

afterEach(() => {
  viewer.unmount();
  clearMockupCaptures("demo");
  document.documentElement.classList.remove("dark");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const LIGHT_SRC = "data:image/webp;base64,AAAA";
const DARK_SRC = "data:image/webp;base64,BBBB";
const LAYOUT = [
  { path: "block-0", rect: { x: 0, y: 100, width: 400, height: 200 } },
];

/** Pages that name no theme, so the dashboard's own scheme draws them. */
const PAGES: MockupPageState[] = overviewPages(3).map((page) => ({
  ...page,
  options: {},
}));

function held(
  page: MockupPageState | undefined,
  scheme: "light" | "dark",
): StoredPageCapture {
  return {
    key: captureKey(defined(page), false, VIEWER_LOCALE, scheme),
    src: scheme === "light" ? LIGHT_SRC : DARK_SRC,
    height: 900,
    blocks: LAYOUT,
  };
}

const inScheme = (scheme: "light" | "dark") =>
  Object.fromEntries(
    PAGES.map((page) => [page.id, held(page, scheme)] as const),
  );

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

async function switchToDark(): Promise<void> {
  document.documentElement.classList.add("dark");
  await new Promise((resolve) => setTimeout(resolve, 0));
  await flush();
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

describe("switching the dashboard's theme after the server holds both themes' captures", () => {
  it("shows every frame's image of the new theme at once, boots no iframe, captures nothing and sends nothing (fails when the lookup reads the capture of one theme alone, so a switch draws every page live again)", async () => {
    await openBoard({
      stored: inScheme("light"),
      storedDark: inScheme("dark"),
    });
    expect(findAll("[data-dms-mockup-overview-preview]")).toHaveLength(0);

    await switchToDark();

    expect(findAll("[data-dms-mockup-overview-preview]")).toHaveLength(0);
    for (const page of PAGES) {
      expect(imageOf(page.id)?.getAttribute("src")).toBe(DARK_SRC);
      expect(imageOf(page.id)?.hasAttribute("data-stale")).toBe(false);
    }
    expect(runtime.pageCaptures.reads).toBe(1);
    expect(runtime.pageCaptures.uploads).toEqual([]);
  });

  it("shows the light image, out of date, for a page with no dark capture while that page is drawn live in dark (fails when a switch blanks a frame that has an image of the other theme)", async () => {
    await openBoard({
      stored: inScheme("light"),
      storedDark: { p1: held(defined(PAGES[0]), "dark") },
    });

    await switchToDark();

    expect(imageOf("p1")?.getAttribute("src")).toBe(DARK_SRC);
    expect(imageOf("p2")?.getAttribute("src")).toBe(LIGHT_SRC);
    expect(imageOf("p2")?.getAttribute("data-stale")).toBe("true");
    expect(livePages().sort()).toEqual(["p2", "p3"]);
  });
});

describe("the idle capture of the theme the dashboard is not in", () => {
  it("draws the pages with no capture of the other theme in hidden frames once the current theme has every image, captures each, sends it as that theme's, and shows it on the switch with no capture (fails when the other theme is never captured, is sent as the current theme's, or its frames show over the page)", async () => {
    await openBoard({ stored: inScheme("light") });

    expect(livePages().sort()).toEqual(["p1", "p2", "p3"]);
    for (const iframe of findAll("[data-dms-mockup-overview-preview]")) {
      expect(iframe.classList.contains("invisible")).toBe(true);
      expect(iframe.hasAttribute("data-background")).toBe(true);
    }
    for (const page of PAGES) {
      await drawFrom(page.id, LAYOUT);
      const iframe = find(
        `[data-dms-mockup-overview-slot="${page.id}"] [data-dms-mockup-overview-preview]`,
      );
      expect(iframe?.getAttribute("data-drawn")).toBe(page.id);
      expect(iframe?.classList.contains("invisible")).toBe(true);
      expect(await answerCapture(page.id, webp(page.id))).toBe(true);
    }
    await vi.waitFor(() =>
      expect(
        runtime.pageCaptures.uploads.map(({ body }) => [body.scheme, body.key]),
      ).toEqual(
        PAGES.map((page) => [
          "dark",
          captureKey(page, false, VIEWER_LOCALE, "dark"),
        ]),
      ),
    );

    await switchToDark();

    for (const page of PAGES) {
      expect(imageOf(page.id)?.getAttribute("src")).toMatch(/^blob:/);
      expect(imageOf(page.id)?.hasAttribute("data-stale")).toBe(false);
    }
    expect(runtime.pageCaptures.uploads).toHaveLength(PAGES.length);
  });

  it("waits while a page has no capture of the current theme, so the pages in view are captured first (fails when the other theme competes with the current one for the frames)", async () => {
    await openBoard({
      stored: {
        ...inScheme("light"),
        p1: { ...held(defined(PAGES[0]), "light"), key: "c3-old" },
      },
    });

    expect(livePages()).toEqual(["p1"]);
  });

  it("draws nothing for the other theme while the tab is hidden, and starts once it is shown (fails when the idle capture ignores document.visibilityState, so a background tab keeps drawing frames)", async () => {
    const setVisibility = (state: "visible" | "hidden") => {
      vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
      document.dispatchEvent(new Event("visibilitychange"));
    };
    setVisibility("hidden");
    await openBoard({ stored: inScheme("light") });

    expect(livePages()).toEqual([]);

    setVisibility("visible");
    await flush();
    await measure();
    await bootLive();

    expect(livePages().sort()).toEqual(["p1", "p2", "p3"]);
  });

  it("gives no slot to a generated page, which has no frame to draw it in, so the pages with frames still draw (fails when the prefetch hands its slots to pages that have no frame, which no iframe can draw)", async () => {
    const generated = {
      ...defined(PAGES[0]),
      id: "g1",
      generated: true as const,
    };
    await openBoard({ stored: inScheme("light") }, [generated, ...PAGES]);

    expect(livePages().sort()).toEqual(["p1", "p2", "p3"]);
  });

  it("draws no frame for a page that names its own theme, which looks the same in both (fails when a pinned page is captured twice)", async () => {
    const pinned = PAGES.map((page) => ({
      ...page,
      options: { theme: "light" as const },
    }));
    await openBoard(
      {
        stored: Object.fromEntries(
          pinned.map((page) => [page.id, held(page, "light")] as const),
        ),
      },
      pinned,
    );

    expect(livePages()).toEqual([]);
  });

  it("captures the other theme of a page on real data but sends it to nobody, as it does the current one (fails when a drawing of live rows reaches the server's cache)", async () => {
    const real = mockupPage({
      id: "live",
      title: "Live",
      options: {},
      tree: [{ type: "KpiCard", options: { title: "Sample" } }],
      realTree: [{ type: "KpiCard", options: { fetchUrl: "/api/kpi" } }],
      livePage: { ref: "/orders" },
    });
    const made = mockupPage({ id: "made", title: "Made", options: {} });
    await openBoard(
      {
        stored: { made: held(made, "light") },
      },
      [real, made],
    );
    expect(livePages().sort()).toEqual(["live", "made"]);
    await drawFrom("live", LAYOUT);
    expect(await answerCapture("live", webp("live-light"))).toBe(true);
    await flush();
    await bootLive();
    await flush();
    expect(livePages().sort()).toEqual(["live", "made"]);
    for (const page of ["live", "made"]) {
      await drawFrom(page, LAYOUT);
      expect(await answerCapture(page, webp(`${page}-dark`))).toBe(true);
    }

    await vi.waitFor(() =>
      expect(
        runtime.pageCaptures.uploads.map(({ page, body }) => [
          page,
          body.scheme,
        ]),
      ).toEqual([["made", "dark"]]),
    );
  });
});
