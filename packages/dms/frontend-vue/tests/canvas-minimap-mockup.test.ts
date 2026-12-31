// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { minimapLayout } from "../layers/dms-ui/app/components/flow-canvas/canvasMinimap";
import { defined } from "./helpers/defined";
import {
  DATABASE_SEGMENT,
  ENTITIES,
  PAGES as DATABASE_PAGES,
} from "./helpers/mockup-database";
import {
  mountOverviewViewer,
  overviewDriver,
  overviewPages,
  VIEWPORT,
} from "./helpers/mockup-overview";
import {
  flush,
  mockupState,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { flushLoaded } from "./helpers/mockup-viewer-parts";

let viewer: MountedViewer;

const driver = overviewDriver(() => viewer);
const { find, findAll, pointer, camera } = driver;

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

async function click(selector: string): Promise<void> {
  defined(find(selector)).click();
  await flush();
}

describe("the minimap of the Overview", () => {
  const MINIMAP = "[data-dms-canvas-minimap]";
  const frames = () => findAll("[data-dms-canvas-minimap-frame]");

  async function mountOverview(): Promise<void> {
    ({ viewer } = await mountOverviewViewer(3, [], {}));
    await driver.measure();
  }

  it("shows one rectangle for each page and the one of the view, in the bottom right corner (fails when the Overview has no minimap, or draws the pages of another mockup)", async () => {
    await mountOverview();

    expect(findAll(MINIMAP)).toHaveLength(1);
    expect(
      frames().map((frame) => frame.dataset.dmsCanvasMinimapFrame),
    ).toEqual(["p1", "p2", "p3"]);
    expect(findAll("[data-dms-canvas-minimap-view]")).toHaveLength(1);
    const placed = defined(find(MINIMAP)?.parentElement).classList;
    expect(placed.contains("bottom-4")).toBe(true);
    expect(placed.contains("right-4")).toBe(true);
  });

  it("is not on a page, and comes back with the Overview (fails when the single page shows a minimap, or the Overview loses it once a page was open)", async () => {
    await mountOverview();

    find('[data-dms-mockup-overview-frame="p2"]')?.dispatchEvent(
      new MouseEvent("dblclick", { bubbles: true }),
    );
    await flush();
    expect(find(MINIMAP)).toBeNull();

    await driver.openOverview({ boot: false });
    expect(findAll(MINIMAP)).toHaveLength(1);
  });

  it("is not drawn on a page opened by the URL (fails when the page view has a minimap of its own)", async () => {
    ({ viewer } = await mountOverviewViewer(3));
    await driver.measure();

    expect(find(MINIMAP)).toBeNull();
  });

  it("is hidden while the DB explorer covers the canvas, and shows again with the pages (fails when the minimap floats over the explorer)", async () => {
    await mountOverview();
    await viewer.publish(
      "state",
      mockupState({ pages: overviewPages(3), entities: ENTITIES }),
    );
    expect(DATABASE_PAGES.length).toBeGreaterThan(0);
    expect(findAll(MINIMAP)).toHaveLength(1);

    await click(DATABASE_SEGMENT);
    await flushLoaded();
    expect(find("[data-dms-mockup-database]")).not.toBeNull();
    expect(find(MINIMAP)).toBeNull();

    await click('[data-dms-mockup-view] [aria-label="dms.mockup.view_pages"]');
    expect(findAll(MINIMAP)).toHaveLength(1);
  });

  function centerOf(page: string) {
    const rect = defined(find(`[data-dms-canvas-minimap-frame="${page}"]`));
    const at = (name: string) => Number(rect.getAttribute(name));
    return {
      x: at("x") + at("width") / 2,
      y: at("y") + at("height") / 2,
    };
  }

  function middleOf(page: string) {
    const frame = driver.frameRect(page);
    return driver.onScreen(page, { x: frame.width / 2, y: frame.height / 2 });
  }

  it("brings the page under a click to the middle of the canvas (fails when a click pans the other way, ignores where it landed, or reads the minimap's pixels as the canvas's)", async () => {
    await mountOverview();
    const surface = defined(find(`${MINIMAP} svg`));

    surface.dispatchEvent(
      pointer("pointerdown", centerOf("p3"), { button: 0 }),
    );
    await flush();

    expect(middleOf("p3").x).toBeCloseTo(VIEWPORT.width / 2, 3);
    expect(middleOf("p3").y).toBeCloseTo(VIEWPORT.height / 2, 3);
  });

  it("follows a drag, and stops following once the pointer is up (fails when a drag pans only once, or keeps panning after the button is released)", async () => {
    await mountOverview();
    const surface = defined(find(`${MINIMAP} svg`));
    const withId = (event: MouseEvent) =>
      Object.defineProperty(event, "pointerId", { value: 7 });
    const send = async (type: string, page: string) => {
      surface.dispatchEvent(
        withId(pointer(type, centerOf(page), { button: 0 })),
      );
      await flush();
    };

    await send("pointerdown", "p1");
    await send("pointermove", "p2");
    expect(middleOf("p2").x).toBeCloseTo(VIEWPORT.width / 2, 3);

    await send("pointerup", "p2");
    const rested = camera();
    await send("pointermove", "p3");
    expect(camera()).toEqual(rested);
  });

  it("draws the view where the canvas looks (fails when the view rectangle is not placed by the camera)", async () => {
    await mountOverview();
    const layout = () =>
      minimapLayout(
        driver.frameIds().map((id) => ({
          id: defined(id),
          rect: driver.frameRect(defined(id)),
        })),
        camera(),
        VIEWPORT,
        { width: 200, height: 140 },
      );
    const view = defined(find("[data-dms-canvas-minimap-view]"));
    const drawn = () =>
      ["x", "y", "width", "height"].map((name) =>
        Number(view.getAttribute(name)),
      );
    const expected = () => {
      const { x, y, width, height } = layout().view;
      return [x, y, width, height];
    };

    expect(drawn()).toEqual(expected());
    await driver.wheel({ deltaX: 200, deltaY: 120 });
    expect(drawn()).toEqual(expected());
  });
});
