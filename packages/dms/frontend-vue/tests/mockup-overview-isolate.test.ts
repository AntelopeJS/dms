// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isolatedPages,
  overviewArrows,
} from "../layers/dms-ui/app/entries/utils/mockupOverviewArrows";
import {
  mountOverviewViewer,
  overviewDriver,
  overviewPages,
} from "./helpers/mockup-overview";
import { mockupState, type MountedViewer } from "./helpers/mockup-runtime";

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

  it("keeps the page and the pages its arrows reach where they were, drops the empty section's title, the other arrows and the minimap's other frames, and fits them (fails when the kept pages are laid out again, a hidden page or its arrow stays, or the camera stays put)", async () => {
    await mount();
    expect(frameIds()).toEqual(everyPage);
    const before = new Map(everyPage.map((id) => [id, frameRect(id)]));
    await driver.wheel({ deltaX: 4000, deltaY: 3000 });
    expect(isInView("p1")).toBe(false);

    await driver.click('[data-dms-mockup-overview-frame="p1"]');
    await isolate();

    expect(frameIds()).toEqual(["p1", "p2", "p3"]);
    for (const id of ["p1", "p2", "p3"]) {
      expect(frameRect(id)).toEqual(before.get(id));
      expect(isInView(id)).toBe(true);
    }
    expect(sections()).toEqual(["Sales", "Admin"]);
    expect(arrows()).toEqual(new Set(["p1>p2", "p3>p1"]));
    expect(minimap()).toEqual(["p1", "p2", "p3"]);
    expect(text(ISOLATE)).toBe("dms.mockup.overview_show_all");
  });

  it("brings every page back, fitted, with Show all pages and with Escape (fails when a page stays hidden or the camera stays on the isolated pages)", async () => {
    await mount();
    await driver.click('[data-dms-mockup-overview-frame="p5"]');
    await isolate();
    expect(frameIds()).toEqual(["p5"]);

    await isolate();
    expect(frameIds()).toEqual(everyPage);
    expect(everyPage.every(isInView)).toBe(true);
    expect(sections()).toEqual(["Sales", "Admin", "Archive"]);

    await isolate();
    expect(frameIds()).toEqual(["p5"]);
    find("[data-dms-mockup-overview]")?.focus();
    expect(await press("Escape")).toBe(true);
    expect(frameIds()).toEqual(everyPage);
    expect(everyPage.every(isInView)).toBe(true);
    expect(arrows()).toEqual(new Set(["p1>p2", "p3>p1"]));
  });

  it("drops the isolation when a page opens from the pill, and comes back with every page (fails when the Overview comes back isolated)", async () => {
    await mount();
    await driver.click('[data-dms-mockup-overview-frame="p3"]');
    await isolate();
    expect(frameIds()).toEqual(["p1", "p3"]);

    await driver.click(ACTION);
    expect(driver.overview()).toBeNull();
    await driver.click("[data-dms-mockup-close-page]");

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
