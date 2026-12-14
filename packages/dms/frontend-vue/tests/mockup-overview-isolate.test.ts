// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isolatedPages,
  overviewArrows,
} from "../layers/dms-ui/app/entries/utils/mockupOverviewArrows";
import {
  framesBounds,
  layoutFrames,
  layoutIsolation,
  OVERVIEW_FRAME_WIDTH,
  OVERVIEW_MIN_HEIGHT,
  type OverviewFrame,
} from "../layers/dms-ui/app/entries/utils/mockupOverview";
import {
  mountOverviewViewer,
  overviewDriver,
  overviewPages,
} from "./helpers/mockup-overview";
import { mockupState, type MountedViewer } from "./helpers/mockup-runtime";
import { defined } from "./helpers/defined";

const PILL = "[data-dms-selection-pill]";
const ACTION = "[data-dms-selection-action]";
const ISOLATE = "[data-dms-selection-isolate]";

const rect = (x: number) => ({ x, y: 0, width: 1000, height: 800 });

describe("the pages a page isolates", () => {
  it("keeps the page and the pages at the other end of its arrows, whichever way they run, and none further (fails when only the links it makes are kept, or a page two arrows away is)", () => {
    const ids = ["orders", "order", "report", "line", "invoice", "stock"];
    const arrows = overviewArrows(
      ids.map((id, index) => ({ id, rect: rect(index * 2000) })),
      [
        { id: "orders", links: ["order"] },
        { id: "order", links: ["invoice"] },
        { id: "report", links: ["orders"] },
        { id: "line", parent: "orders" },
        { id: "invoice" },
        { id: "stock" },
      ],
    );

    expect(isolatedPages(arrows, "orders")).toEqual(
      new Set(["orders", "order", "report", "line"]),
    );
    expect(isolatedPages(arrows, "stock")).toEqual(new Set(["stock"]));
  });
});

describe("the layout of an isolated page", () => {
  const specs = [
    { id: "caller", links: ["hub"] },
    { id: "far", links: ["caller"] },
    { id: "hub", links: ["target", "peer"], height: 1400 },
    { id: "target" },
    { id: "peer", links: ["hub"], height: 1000 },
    { id: "child", parent: "hub" },
    { id: "alone" },
  ];
  const full = layoutFrames(specs);
  const arrows = overviewArrows(full, specs);
  const isolate = (page: string) => layoutIsolation(page, full, arrows);
  const rectOf = (frames: readonly OverviewFrame[], id: string) =>
    defined(frames.find((frame) => frame.id === id)).rect;
  const middleOf = (frames: readonly OverviewFrame[], id: string) => {
    const { x, width } = rectOf(frames, id);
    return x + width / 2;
  };

  it("keeps the pages isolatedPages names and no other, in the full layout's order (fails when a page further away is kept, or the order of the full layout is lost)", () => {
    const frames = isolate("hub");

    expect(frames.map((frame) => frame.id)).toEqual([
      "caller",
      "hub",
      "target",
      "peer",
      "child",
    ]);
    expect(new Set(frames.map((frame) => frame.id))).toEqual(
      isolatedPages(arrows, "hub"),
    );
  });

  it("puts the pages that link to the page above it and the pages it reaches below, a two-way link and a sub-page among the lower ones (fails when a two-way link or the parent link is laid out above, or the bands are not stacked in that order)", () => {
    const frames = isolate("hub");
    const hub = rectOf(frames, "hub");

    const caller = rectOf(frames, "caller");
    expect(caller.y + caller.height).toBeLessThan(hub.y);
    for (const id of ["target", "peer", "child"]) {
      expect(rectOf(frames, id).y).toBeGreaterThan(hub.y + hub.height);
    }
  });

  it("lays each band out left to right in the full layout's order, one row of frames of the same top (fails when a band is not one row in order)", () => {
    const frames = isolate("hub");
    const lower = ["target", "peer", "child"].map((id) => rectOf(frames, id));

    expect(new Set(lower.map((rect) => rect.y)).size).toBe(1);
    expect(lower.map((rect) => rect.x)).toEqual(
      lower.map((rect) => rect.x).sort((a, b) => a - b),
    );
    expect(new Set(lower.map((rect) => rect.x)).size).toBe(3);
  });

  it("centres every band on the page's middle (fails when a band starts at the left edge, or is centred on the canvas's origin)", () => {
    const frames = isolate("hub");
    const lower = framesBounds(
      frames.filter((frame) => ["target", "peer", "child"].includes(frame.id)),
    );
    const upper = framesBounds(frames.filter((frame) => frame.id === "caller"));

    expect(middleOf(frames, "hub")).toBe(OVERVIEW_FRAME_WIDTH / 2);
    expect(defined(lower).x + defined(lower).width / 2).toBe(
      middleOf(frames, "hub"),
    );
    expect(defined(upper).x + defined(upper).width / 2).toBe(
      middleOf(frames, "hub"),
    );
  });

  it("keeps each frame's height of the full layout and overlaps no frame (fails when a frame is shrunk to the minimum height or two frames overlap)", () => {
    const frames = isolate("hub");

    expect(rectOf(frames, "hub").height).toBe(1400);
    expect(rectOf(frames, "peer").height).toBe(1000);
    expect(rectOf(frames, "target").height).toBe(OVERVIEW_MIN_HEIGHT);
    for (const [index, left] of frames.entries()) {
      for (const right of frames.slice(index + 1)) {
        const apart =
          left.rect.x + left.rect.width <= right.rect.x ||
          right.rect.x + right.rect.width <= left.rect.x ||
          left.rect.y + left.rect.height <= right.rect.y ||
          right.rect.y + right.rect.height <= left.rect.y;
        expect(apart).toBe(true);
      }
    }
  });

  it("lays the page with only a link into it as the lowest, and only a link out of it as the highest (fails when the bands are in the other order)", () => {
    const callee = isolate("target");
    const caller = isolate("caller");

    expect(rectOf(callee, "hub").y).toBeLessThan(rectOf(callee, "target").y);
    expect(rectOf(caller, "caller").y).toBeLessThan(rectOf(caller, "hub").y);
    expect(rectOf(caller, "far").y).toBeLessThan(rectOf(caller, "caller").y);
  });

  it("puts a page with no arrow alone at the origin, whatever its place in the full layout (fails when it keeps its place among every page)", () => {
    expect(rectOf(full, "alone").x).toBeGreaterThan(0);
    expect(isolate("alone")).toEqual([
      {
        id: "alone",
        rect: {
          x: 0,
          y: 0,
          width: OVERVIEW_FRAME_WIDTH,
          height: OVERVIEW_MIN_HEIGHT,
        },
      },
    ]);
  });

  it("returns none for a page the layout lacks, and never changes the full layout it reads (fails when a missing page keeps frames, or the input frames are moved)", () => {
    const before = structuredClone(full);

    expect(layoutIsolation("missing", full, arrows)).toEqual([]);
    isolate("hub");
    expect(full).toEqual(before);
  });
});

describe("isolating a page of the Overview", () => {
  let viewer: MountedViewer;
  const driver = overviewDriver(() => viewer);
  const { find, findAll, frameIds, frameRect, isInView, press } = driver;

  afterEach(() => {
    viewer.unmount();
    vi.unstubAllGlobals();
  });

  async function mount(): Promise<void> {
    ({ viewer } = await mountOverviewViewer(5));
    const linksOf = [["p2"], [], ["p1"], [], []];
    const sectionOf = ["sales", "sales", "admin", "sales", "archive"];
    await viewer.publish(
      "state",
      mockupState({
        categories: [
          { id: "sales", title: "Sales" },
          { id: "admin", title: "Admin" },
          { id: "archive", title: "Archive" },
        ],
        pages: overviewPages(5).map((page, index) => ({
          ...page,
          links: linksOf[index],
          category: sectionOf[index],
        })),
      }),
    );
    await driver.openOverview();
  }

  const pill = () => find(PILL);
  const text = (selector: string) => find(selector)?.textContent?.trim();
  const isolate = () => driver.click(ISOLATE);
  const sections = () =>
    findAll("[data-dms-mockup-overview-section-title]").map((title) =>
      title.textContent?.trim(),
    );
  const arrows = () =>
    new Set(
      findAll("[data-dms-mockup-overview-arrow]").map((path) =>
        path.getAttribute("data-dms-mockup-overview-arrow"),
      ),
    );
  const minimap = () =>
    findAll("[data-dms-canvas-minimap-frame]").map((frame) =>
      frame.getAttribute("data-dms-canvas-minimap-frame"),
    );
  const everyPage = ["p1", "p2", "p4", "p3", "p5"];

  it("names the picked page in a pill with Open in builder and Focus, and shows none while no page is picked (fails when the pill is missing or names another page)", async () => {
    await mount();
    expect(pill()).toBeNull();

    await driver.click('[data-dms-mockup-overview-frame="p1"]');

    expect(pill()?.textContent).toContain("Page 1");
    expect(pill()?.dataset.dmsSelectionPill).toBe("overview");
    expect(pill()?.parentElement?.className).toContain("top-13.25");
    expect(text(ACTION)).toBe("dms.mockup.overview_open_button");
    expect(text(ISOLATE)).toBe("dms.mockup.overview_isolate");
  });

  it("lays the kept pages out again, the page that links to it above and the page it links to below, drops every section title, the other arrows and the minimap's other frames, and fits them (fails when the kept pages stay at their places among every page, a section title or a hidden page or its arrow stays, or the camera stays put)", async () => {
    await mount();
    await driver.wheel({ deltaX: 4000, deltaY: 3000 });
    expect(isInView("p1")).toBe(false);

    await driver.click('[data-dms-mockup-overview-frame="p1"]');
    await isolate();

    expect(frameIds()).toEqual(["p1", "p2", "p3"]);
    const [p1, p2, p3] = ["p1", "p2", "p3"].map(frameRect);
    expect(p3.y + p3.height).toBeLessThan(p1.y);
    expect(p1.y + p1.height).toBeLessThan(p2.y);
    expect(new Set([p1.x, p2.x, p3.x]).size).toBe(1);
    for (const id of ["p1", "p2", "p3"]) expect(isInView(id)).toBe(true);
    expect(sections()).toEqual([]);
    expect(arrows()).toEqual(new Set(["p1>p2", "p3>p1"]));
    expect(minimap()).toEqual(["p1", "p2", "p3"]);
    expect(text(ISOLATE)).toBe("dms.mockup.overview_show_all");
  });

  it("brings every page back, fitted, to the place it had before the isolation, with Show all pages and with Escape (fails when a page stays hidden, a page comes back elsewhere, or the camera stays on the isolated pages)", async () => {
    await mount();
    const before = new Map(everyPage.map((id) => [id, frameRect(id)]));
    const expectBack = () => {
      expect(frameIds()).toEqual(everyPage);
      for (const id of everyPage) {
        expect(isInView(id)).toBe(true);
        expect(frameRect(id)).toEqual(before.get(id));
      }
    };
    await driver.click('[data-dms-mockup-overview-frame="p1"]');
    await isolate();
    await isolate();
    expectBack();
    expect(sections()).toEqual(["Sales", "Admin", "Archive"]);

    await isolate();
    find("[data-dms-mockup-overview]")?.focus();
    expect(await press("Escape")).toBe(true);
    expectBack();
    expect(arrows()).toEqual(new Set(["p1>p2", "p3>p1"]));
  });

  it("drops the isolation when a page opens from the pill, and comes back with every page (fails when the Overview comes back isolated)", async () => {
    await mount();
    await driver.click('[data-dms-mockup-overview-frame="p3"]');
    await isolate();
    expect(frameIds()).toEqual(["p1", "p3"]);

    await driver.click(ACTION);
    expect(driver.overview()).toBeNull();
    await driver.click('[data-dms-mockup-back="diagram"]');

    expect(frameIds()).toEqual(everyPage);
    expect(pill()).toBeNull();
  });

  it("drops the isolation when the Diagramme's tab is left (fails when the tab comes back isolated)", async () => {
    await mount();
    await driver.click('[data-dms-mockup-overview-frame="p3"]');
    await isolate();
    expect(frameIds()).toEqual(["p1", "p3"]);

    await driver.click(
      '[data-dms-mockup-mode-switch] [aria-label="dms.mockup.mode_components"]',
    );
    await driver.click(
      '[data-dms-mockup-mode-switch] [aria-label="dms.mockup.view_pages"]',
    );

    expect(frameIds()).toEqual(everyPage);
  });
});
