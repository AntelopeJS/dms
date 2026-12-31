import { describe, expect, it } from "vitest";
import {
  assignSlots,
  fitCamera,
  fitClear,
  frameTitleScale,
  framesBounds,
  layoutFrames,
  layoutSections,
  LIVE_FRAME_MIN_SCREEN_WIDTH,
  OVERVIEW_FRAME_WIDTH,
  OVERVIEW_MIN_HEIGHT,
  pageAt,
  SECTION_LABEL_SCREEN_HEIGHT,
  sectionLabelScale,
  revealCamera,
  TITLES_ROOM,
  wantedLivePages,
  type OverviewFrame,
} from "../layers/dms-ui/app/entries/utils/mockupOverview";
import {
  CANVAS_ZOOM,
  zoomAt,
  zoomFloor,
} from "../layers/dms-ui/app/components/flow-canvas/canvasCamera";
import { defined } from "./helpers/defined";

const pages = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ id: `p${index + 1}` }));

const VIEWPORT = { width: 1200, height: 800 };

function onScreen(
  frame: OverviewFrame,
  camera: { x: number; y: number; zoom: number },
) {
  return {
    left: camera.x + frame.rect.x * camera.zoom,
    top: camera.y + frame.rect.y * camera.zoom,
    right: camera.x + (frame.rect.x + frame.rect.width) * camera.zoom,
    bottom: camera.y + (frame.rect.y + frame.rect.height) * camera.zoom,
  };
}

describe("the frames' layout", () => {
  it("puts up to eight pages in one row, in their order, at the desktop width (fails when the order is lost or the frames overlap)", () => {
    const frames = layoutFrames(pages(8));

    expect(frames.map((frame) => frame.id)).toEqual([
      "p1",
      "p2",
      "p3",
      "p4",
      "p5",
      "p6",
      "p7",
      "p8",
    ]);
    expect(new Set(frames.map((frame) => frame.rect.y))).toEqual(new Set([0]));
    for (const [index, frame] of frames.entries()) {
      expect(frame.rect.width).toBe(OVERVIEW_FRAME_WIDTH);
      const next = frames[index + 1];
      if (next) {
        expect(next.rect.x).toBeGreaterThan(frame.rect.x + frame.rect.width);
      }
    }
  });

  it("draws a page at its reported height, and a short or unmeasured one at the least height (fails when a frame shrinks to its content)", () => {
    const frames = layoutFrames([
      { id: "tall", height: 2400 },
      { id: "short", height: 300 },
      { id: "unmeasured" },
    ]);

    expect(frames.map((frame) => frame.rect.height)).toEqual([
      2400,
      OVERVIEW_MIN_HEIGHT,
      OVERVIEW_MIN_HEIGHT,
    ]);
  });

  it("wraps more than eight pages into rows of even length, each below the tallest frame of the row above (fails when 10 pages make a row of 8 and one of 2, or rows overlap)", () => {
    const frames = layoutFrames(
      pages(10).map((page, index) => ({
        ...page,
        height: index === 2 ? 3000 : 1000,
      })),
    );
    const rows = Map.groupBy(frames, (frame) => frame.rect.y);

    expect(
      [...rows.values()].map((row) => row.map((frame) => frame.id)),
    ).toEqual([
      ["p1", "p2", "p3", "p4", "p5"],
      ["p6", "p7", "p8", "p9", "p10"],
    ]);
    expect(frames[5]?.rect.x).toBe(frames[0]?.rect.x);
    expect(frames[5]?.rect.y).toBeGreaterThan(3000);
  });

  it("keeps rows as even as can be when the pages do not split evenly", () => {
    const sizes = (count: number) =>
      [
        ...Map.groupBy(
          layoutFrames(pages(count)),
          (frame) => frame.rect.y,
        ).values(),
      ].map((row) => row.length);

    expect(sizes(9)).toEqual([5, 4]);
    expect(sizes(17)).toEqual([6, 6, 5]);
  });
});

describe("fitting every page", () => {
  it("shows every frame inside the viewport, off its edges, centred (fails when a frame is cut off or the canvas sits in a corner)", () => {
    const frames = layoutFrames(pages(10));
    const camera = fitCamera(defined(framesBounds(frames)), VIEWPORT, 48);
    const boxes = frames.map((frame) => onScreen(frame, camera));

    for (const box of boxes) {
      expect(box.left).toBeGreaterThanOrEqual(48 - 0.001);
      expect(box.top).toBeGreaterThanOrEqual(48 - 0.001);
      expect(box.right).toBeLessThanOrEqual(VIEWPORT.width - 48 + 0.001);
      expect(box.bottom).toBeLessThanOrEqual(VIEWPORT.height - 48 + 0.001);
    }
    const left = Math.min(...boxes.map((box) => box.left));
    const right = Math.max(...boxes.map((box) => box.right));
    expect(left).toBeCloseTo(VIEWPORT.width - right);
  });

  it("shows every frame of 150 pages in ten sections, below the usual least zoom when they need it (fails when Fit stops at the least zoom)", () => {
    const sections = Array.from({ length: 10 }, (_, section) => ({
      label: section,
      pages: Array.from({ length: 15 }, (_, index) => ({
        id: `s${section}-p${index}`,
        height: 2300,
      })),
    }));
    const { frames } = layoutSections(sections);
    const camera = fitCamera(defined(framesBounds(frames)), VIEWPORT, 48);

    expect(camera.zoom).toBeLessThan(CANVAS_ZOOM.min);
    for (const frame of frames) {
      const box = onScreen(frame, camera);
      expect(box.top).toBeGreaterThanOrEqual(48 - 0.001);
      expect(box.bottom).toBeLessThanOrEqual(VIEWPORT.height - 48 + 0.001);
    }
    expect(zoomFloor(camera)).toBe(camera.zoom);
    expect(
      zoomAt(camera, camera.zoom / 2, { x: 0, y: 0 }, zoomFloor(camera)).zoom,
    ).toBe(camera.zoom);
  });

  it("keeps the usual least zoom for pages that fit above it (fails when the floor follows a close fit)", () => {
    expect(zoomFloor({ x: 0, y: 0, zoom: 0.3 })).toBe(CANVAS_ZOOM.min);
    expect(zoomFloor(undefined)).toBe(CANVAS_ZOOM.min);
  });

  it("never zooms a single page past its real size", () => {
    const camera = fitCamera(
      { x: 0, y: 0, width: 400, height: 300 },
      VIEWPORT,
      48,
    );
    expect(camera.zoom).toBe(1);
  });
});

describe("bringing a frame into view", () => {
  const frames = layoutFrames(pages(5));
  const camera = { x: 40, y: 60, zoom: 0.25 };

  it("pans the least that shows a frame off to the right, at the same zoom (fails when it recentres or zooms)", () => {
    const frame = defined(frames[4]);
    const revealed = revealCamera(camera, frame.rect, VIEWPORT, 32);

    expect(revealed.zoom).toBe(camera.zoom);
    expect(revealed.y).toBe(camera.y);
    expect(onScreen(frame, revealed).right).toBeCloseTo(VIEWPORT.width - 32);
  });

  it("leaves the camera alone when the frame is already in view", () => {
    expect(revealCamera(camera, defined(frames[0]).rect, VIEWPORT, 32)).toEqual(
      camera,
    );
  });

  it("shows a frame larger than the viewport from its top left corner", () => {
    const frame = defined(frames[3]);
    const revealed = revealCamera(
      { x: 0, y: 0, zoom: 1 },
      frame.rect,
      VIEWPORT,
      32,
    );
    expect(onScreen(frame, revealed).left).toBeCloseTo(32);
    expect(onScreen(frame, revealed).top).toBeCloseTo(32);
  });
});

describe("the page under the pointer", () => {
  const frames = layoutFrames(pages(3));
  const camera = { x: 50, y: 80, zoom: 0.5 };

  it("names the frame's page and the point of that page, whatever the pan and the zoom (fails when the point is read on the canvas, not the page)", () => {
    const second = defined(frames[1]).rect;
    const at = {
      x: camera.x + (second.x + 640) * camera.zoom,
      y: camera.y + (second.y + 200) * camera.zoom,
    };

    expect(pageAt(frames, camera, at)).toEqual({
      page: "p2",
      point: { x: 640, y: 200 },
    });
  });

  it("names no page between two frames", () => {
    const first = defined(frames[0]).rect;
    const at = {
      x: camera.x + (first.x + first.width + 20) * camera.zoom,
      y: camera.y + 100 * camera.zoom,
    };
    expect(pageAt(frames, camera, at)).toBeUndefined();
  });
});

describe("the frames drawn live", () => {
  const frames = layoutFrames(pages(8));

  const centredOn = (index: number, zoom: number) => {
    const { rect } = defined(frames[index]);
    return {
      x: VIEWPORT.width / 2 - (rect.x + rect.width / 2) * zoom,
      y: VIEWPORT.height / 2 - (rect.y + rect.height / 2) * zoom,
      zoom,
    };
  };
  const wanted = (
    camera: { x: number; y: number; zoom: number },
    options: { picked?: string; stale?: string[]; outdated?: string[] } = {},
  ) =>
    wantedLivePages({
      frames,
      camera,
      viewport: VIEWPORT,
      picked: options.picked,
      needsCapture: (id) =>
        [...(options.stale ?? []), ...(options.outdated ?? [])].includes(id),
      hasImage: (id) => options.outdated?.includes(id) ?? false,
    });

  it("wants the frames in view, nearest the middle first, and no frame that is out of view (fails when every frame of the mockup loads or the order ignores the middle)", () => {
    expect(wanted(centredOn(3, 0.5))).toEqual(["p4", "p3", "p5"]);
    expect(wanted(centredOn(0, 0.5))).toEqual(["p1", "p2"]);
  });

  it("wants no frame for being in view while a frame is narrower than the least width, only the pages that need an image (fails when a zoomed-out view loads every page it shows)", () => {
    const zoom = (LIVE_FRAME_MIN_SCREEN_WIDTH - 1) / OVERVIEW_FRAME_WIDTH;

    expect(wanted(centredOn(3, zoom))).toEqual([]);
    expect(wanted(centredOn(3, zoom), { stale: ["p8", "p2"] })).toEqual([
      "p2",
      "p8",
    ]);
    expect(
      wanted(centredOn(3, LIVE_FRAME_MIN_SCREEN_WIDTH / OVERVIEW_FRAME_WIDTH)),
    ).not.toEqual([]);
  });

  it("wants the picked page first, wherever it is, and once (fails when the picked page loses its slot to the pages in view or is listed twice)", () => {
    expect(wanted(centredOn(3, 0.5), { picked: "p8" })).toEqual([
      "p8",
      "p4",
      "p3",
      "p5",
    ]);
    expect(wanted(centredOn(3, 0.5), { picked: "p3" })).toEqual([
      "p3",
      "p4",
      "p5",
    ]);
    expect(wanted(centredOn(3, 0.5), { picked: "gone" })).toEqual([
      "p4",
      "p3",
      "p5",
    ]);
  });

  it("wants a page whose image is out of date only while its frame is on the screen, zoomed in or out, and a page with no image wherever it is (fails when a change every page draws, such as the design's, recaptures the whole mockup at once)", () => {
    expect(
      wanted(centredOn(3, 0.5), { outdated: ["p4", "p8"], stale: ["p1"] }),
    ).toEqual(["p4", "p3", "p5", "p1"]);
    const zoom = (LIVE_FRAME_MIN_SCREEN_WIDTH - 1) / OVERVIEW_FRAME_WIDTH;
    expect(wanted(centredOn(3, zoom), { outdated: ["p4"] })).toEqual(["p4"]);
  });

  it("wants, after the pages in view, every page that needs an image, nearest first (fails when a far page is never drawn to be captured)", () => {
    expect(wanted(centredOn(3, 0.5), { stale: ["p8", "p6", "p1"] })).toEqual([
      "p4",
      "p3",
      "p5",
      "p6",
      "p1",
      "p8",
    ]);
  });

  it("puts a page in view that needs an image before those that have one, so a view of more frames than slots captures each (fails when pages already captured hold every slot)", () => {
    expect(wanted(centredOn(3, 0.5), { stale: ["p5"] })).toEqual([
      "p5",
      "p4",
      "p3",
    ]);
  });

  it("gives each wanted page a slot up to the capacity, nearest first (fails when the pool grows past it)", () => {
    expect(assignSlots([], ["p1", "p2", "p3"], 2)).toEqual(["p1", "p2"]);
  });

  it("keeps a page in the slot it had, so its iframe is not redrawn (fails when slots are reassigned in order)", () => {
    expect(assignSlots(["p1", "p2", "p3"], ["p3", "p1", "p2"], 3)).toEqual([
      "p1",
      "p2",
      "p3",
    ]);
  });

  it("hands a page newly in view the slot of the page wanted least, and keeps the others (fails when a slot in view is taken)", () => {
    expect(
      assignSlots(["p1", "p2", "p3"], ["p4", "p2", "p3", "p1"], 3),
    ).toEqual(["p4", "p2", "p3"]);
    expect(assignSlots(["p1", "p2", "p3"], ["p5", "p2", "p1"], 3)).toEqual([
      "p1",
      "p2",
      "p5",
    ]);
  });

  it("leaves a slot drawing its page while nothing needs it, ready for a pan back", () => {
    expect(assignSlots(["p1", "p2"], ["p2"], 4)).toEqual(["p1", "p2"]);
  });
});

describe("the order in which the pages of a zoomed-out view get their images", () => {
  it("wants a page on the screen that needs an image before one off the screen, even one nearer the middle of the view (fails when the frames a zoomed-out view shows wait for pages the user cannot see)", () => {
    const zoom = (LIVE_FRAME_MIN_SCREEN_WIDTH - 1) / OVERVIEW_FRAME_WIDTH;
    const view = {
      width: VIEWPORT.width / zoom,
      height: VIEWPORT.height / zoom,
    };
    const frame = (id: string, x: number, y: number): OverviewFrame => ({
      id,
      rect: { x, y, width: OVERVIEW_FRAME_WIDTH, height: OVERVIEW_MIN_HEIGHT },
    });
    const atEdge = frame(
      "edge",
      view.width - OVERVIEW_FRAME_WIDTH / 2,
      view.height / 2 - OVERVIEW_MIN_HEIGHT / 2,
    );
    const above = frame(
      "above",
      view.width / 2 - OVERVIEW_FRAME_WIDTH / 2,
      -OVERVIEW_MIN_HEIGHT - 100,
    );

    expect(
      wantedLivePages({
        frames: [above, atEdge],
        camera: { x: 0, y: 0, zoom },
        viewport: VIEWPORT,
        picked: undefined,
        needsCapture: () => true,
        hasImage: () => false,
      }),
    ).toEqual(["edge", "above"]);
  });
});

describe("a fit beside a control in a corner", () => {
  const corner = { x: 900, y: 50, width: 250, height: 40, isCorner: true };
  const toolbar = { x: 400, y: 730, width: 400, height: 60 };
  const fit = (width: number, height: number) =>
    fitClear({ x: 0, y: 0, width, height }, VIEWPORT, [corner, toolbar], {
      padding: 60,
      margin: 40,
    });

  it("takes the whole height for a tall diagram the control stays beside, and goes under the control for one it would cover (fails when the control always takes a strip, or never does)", () => {
    const tall = fit(1000, 6100);
    expect(tall.zoom).toBeCloseTo((730 - 120) / 6100);
    expect(tall.y).toBeCloseTo(60);

    const wide = fit(10000, 6100);
    expect(wide.y).toBeGreaterThanOrEqual(corner.y + corner.height + 60);
  });

  it("gives a control in a bottom corner the side or the edge that leaves the largest drawing (fails when it takes its narrowest strip whatever it shows)", () => {
    const minimap = { x: 984, y: 644, width: 200, height: 140, isCorner: true };
    const camera = fitClear(
      { x: 0, y: 0, width: 3000, height: 2000 },
      VIEWPORT,
      [minimap],
      { padding: 60, margin: 40 },
    );

    expect(camera.zoom).toBeCloseTo((984 - 120) / 3000);
  });
});

describe("a frame's title at low zoom", () => {
  it("keeps its screen size close up, and at the fit of a large mockup stays in the room over its row, clear of the arrows (fails when it keeps its screen size at every zoom and runs over the row above)", () => {
    expect(frameTitleScale(0.5)).toBeCloseTo(2);
    expect(28 * frameTitleScale(0.04)).toBeLessThanOrEqual(TITLES_ROOM);
  });
});

describe("a section's label at low zoom", () => {
  it.each([0.06, 0.1, 0.15, 0.5, 1])(
    "stays clear of the frames of the section above at %f zoom (fails when the label keeps its screen size past the room the layout leaves)",
    (zoom) => {
      const { frames, labels } = layoutSections([
        { label: "Sales", pages: pages(2) },
        { label: "Fulfilment", pages: [{ id: "q1" }] },
      ]);
      const above = Math.max(
        ...frames
          .filter((frame) => frame.id.startsWith("p"))
          .map(({ rect }) => rect.y + rect.height),
      );
      const second = labels[1];
      const top =
        second.y - SECTION_LABEL_SCREEN_HEIGHT * sectionLabelScale(zoom);
      expect(top).toBeGreaterThanOrEqual(above);
    },
  );

  it("keeps its screen size where it fits and shrinks below, never growing past it (fails when the scale ignores the zoom)", () => {
    expect(sectionLabelScale(0.5)).toBeCloseTo(2);
    expect(sectionLabelScale(CANVAS_ZOOM.min)).toBeLessThan(
      1 / CANVAS_ZOOM.min,
    );
    expect(sectionLabelScale(0.02)).toBeLessThanOrEqual(
      sectionLabelScale(0.04),
    );
  });
});
