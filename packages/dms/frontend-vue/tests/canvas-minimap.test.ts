// @vitest-environment jsdom
import { createApp, h, nextTick, shallowRef, type App } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import CanvasMinimap from "../layers/dms-ui/app/components/flow-canvas/CanvasMinimap.vue";
import {
  minimapLayout,
  minimapToWorld,
  panToCenter,
  MINIMAP_PADDING_PX,
  type MinimapFrame,
} from "../layers/dms-ui/app/components/flow-canvas/canvasMinimap";
import type { CanvasView } from "../layers/dms-ui/app/components/flow-canvas/canvasCamera";
import { defined } from "./helpers/defined";

const SIZE = { width: 200, height: 140 };
const VIEWPORT = { width: 1200, height: 800 };
const FRAMES: MinimapFrame[] = [
  { id: "a", rect: { x: 0, y: 0, width: 1280, height: 800 } },
  { id: "b", rect: { x: 1440, y: 0, width: 1280, height: 1600 } },
];

describe("the minimap's layout", () => {
  it("fits every frame inside the minimap off its edges, centred, in the frames' own proportions (fails when a frame overflows, the room is ignored or the aspect is stretched)", () => {
    const view: CanvasView = { x: 0, y: 0, zoom: 1 };
    const layout = minimapLayout(FRAMES, view, VIEWPORT, SIZE);

    for (const { rect } of layout.frames) {
      expect(rect.x).toBeGreaterThanOrEqual(MINIMAP_PADDING_PX - 1e-9);
      expect(rect.y).toBeGreaterThanOrEqual(MINIMAP_PADDING_PX - 1e-9);
      expect(rect.x + rect.width).toBeLessThanOrEqual(
        SIZE.width - MINIMAP_PADDING_PX + 1e-9,
      );
      expect(rect.y + rect.height).toBeLessThanOrEqual(
        SIZE.height - MINIMAP_PADDING_PX + 1e-9,
      );
    }
    const [first, second] = layout.frames;
    expect(defined(first).rect.width / defined(first).rect.height).toBeCloseTo(
      1280 / 800,
    );
    expect(
      defined(second).rect.height / defined(first).rect.height,
    ).toBeCloseTo(2);
    expect(defined(second).rect.x - defined(first).rect.x).toBeCloseTo(
      1440 * layout.scale,
    );
  });

  it("draws what the canvas shows at the camera's place and at its zoom (fails when the visible rect ignores the zoom or the pan)", () => {
    const flat = minimapLayout(FRAMES, { x: 0, y: 0, zoom: 1 }, VIEWPORT, SIZE);
    const zoomedOut = minimapLayout(
      FRAMES,
      { x: 0, y: 0, zoom: 0.5 },
      VIEWPORT,
      SIZE,
    );
    const panned = minimapLayout(
      FRAMES,
      { x: -1440, y: -100, zoom: 1 },
      VIEWPORT,
      SIZE,
    );

    expect(flat.view.width / flat.scale).toBeCloseTo(VIEWPORT.width);
    expect(zoomedOut.view.width / zoomedOut.scale).toBeCloseTo(
      VIEWPORT.width * 2,
    );
    expect(minimapToWorld(panned, panned.view).x).toBeCloseTo(1440);
    expect(minimapToWorld(panned, panned.view).y).toBeCloseTo(100);
  });

  it("keeps the view on the minimap when the canvas is panned far from every frame (fails when the extent is the frames' alone)", () => {
    const layout = minimapLayout(
      FRAMES,
      { x: 90_000, y: -40_000, zoom: 1 },
      VIEWPORT,
      SIZE,
    );

    expect(layout.view.x).toBeGreaterThanOrEqual(0);
    expect(layout.view.y).toBeGreaterThanOrEqual(0);
    expect(layout.view.x + layout.view.width).toBeLessThanOrEqual(SIZE.width);
    expect(layout.view.y + layout.view.height).toBeLessThanOrEqual(SIZE.height);
  });

  it("draws the view alone for a canvas with no frame yet (fails when an empty canvas gives no scale)", () => {
    const layout = minimapLayout([], { x: 0, y: 0, zoom: 1 }, VIEWPORT, SIZE);

    expect(layout.frames).toEqual([]);
    expect(Number.isFinite(layout.scale)).toBe(true);
    expect(layout.view.width).toBeGreaterThan(0);
  });

  it("reads a point of the minimap back as the world point drawn there (fails when the inverse leaves out the centring or the scale)", () => {
    const layout = minimapLayout(
      FRAMES,
      { x: 0, y: 0, zoom: 1 },
      VIEWPORT,
      SIZE,
    );
    const second = defined(layout.frames[1]).rect;

    const world = minimapToWorld(layout, {
      x: second.x + second.width / 2,
      y: second.y + second.height / 2,
    });

    expect(world.x).toBeCloseTo(1440 + 640);
    expect(world.y).toBeCloseTo(800);
  });

  it("pans by what brings a world point to the middle of the viewport (fails when the pan is the opposite way or ignores the zoom)", () => {
    const view: CanvasView = { x: 100, y: 50, zoom: 0.5 };
    const world = { x: 2000, y: 900 };

    const move = panToCenter(view, VIEWPORT, world);

    expect(view.x + move.x + world.x * view.zoom).toBeCloseTo(600);
    expect(view.y + move.y + world.y * view.zoom).toBeCloseTo(400);
  });
});

describe("the minimap", () => {
  let app: App | undefined;

  afterEach(() => {
    app?.unmount();
    app = undefined;
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  async function mountMinimap(view: CanvasView) {
    vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
    const panBy = vi.fn<(dx: number, dy: number) => void>();
    app = createApp({
      render: () =>
        h(CanvasMinimap, {
          frames: FRAMES,
          view,
          viewport: VIEWPORT,
          camera: { panBy },
          size: SIZE,
        }),
    });
    const host = document.createElement("div");
    document.body.append(host);
    app.mount(host);
    await nextTick();
    const surface = defined(host.querySelector<SVGSVGElement>("svg"));
    surface.getBoundingClientRect = () => new DOMRect(30, 40, 200, 140);
    const press = (type: string, at: { x: number; y: number }) => {
      const event = new MouseEvent(type, {
        clientX: 30 + at.x,
        clientY: 40 + at.y,
        bubbles: true,
        cancelable: true,
      });
      Object.defineProperty(event, "pointerId", { value: 1 });
      surface.dispatchEvent(event);
    };
    return { host, press, panBy };
  }

  it("draws a rectangle for each frame and one for the view, and is marked as chrome (fails when a frame is dropped or a wheel over it would reach the canvas)", async () => {
    const { host } = await mountMinimap({ x: 0, y: 0, zoom: 1 });

    expect(
      [...host.querySelectorAll("[data-dms-canvas-minimap-frame]")].map(
        (frame) => frame.getAttribute("data-dms-canvas-minimap-frame"),
      ),
    ).toEqual(["a", "b"]);
    expect(host.querySelector("[data-dms-canvas-minimap-view]")).not.toBeNull();
    expect(
      host
        .querySelector("[data-dms-canvas-minimap]")
        ?.hasAttribute("data-dms-canvas-chrome"),
    ).toBe(true);
  });

  it("brings the canvas's middle to the point clicked, and follows a drag until the pointer is up (fails when a click does nothing, a drag stops after one move, or it follows the pointer after release)", async () => {
    const view: CanvasView = { x: 0, y: 0, zoom: 1 };
    const { press, panBy } = await mountMinimap(view);
    const layout = minimapLayout(FRAMES, view, VIEWPORT, SIZE);
    const at = { x: 120, y: 70 };
    const moveFor = (point: { x: number; y: number }) =>
      panToCenter(view, VIEWPORT, minimapToWorld(layout, point));

    press("pointerdown", at);
    press("pointermove", { x: 130, y: 75 });
    press("pointerup", { x: 130, y: 75 });
    press("pointermove", { x: 10, y: 10 });

    expect(panBy).toHaveBeenCalledTimes(2);
    expect(panBy).toHaveBeenNthCalledWith(1, moveFor(at).x, moveFor(at).y);
    expect(panBy).toHaveBeenNthCalledWith(
      2,
      moveFor({ x: 130, y: 75 }).x,
      moveFor({ x: 130, y: 75 }).y,
    );
  });
  it("keeps the view where a held pointer put it while the canvas pans under it (fails when the minimap's extent follows the view during a drag, so the same pointer position drifts the view)", async () => {
    vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
    const view = shallowRef<CanvasView>({ x: 0, y: 0, zoom: 0.3 });
    app = createApp({
      render: () =>
        h(CanvasMinimap, {
          frames: FRAMES,
          view: view.value,
          viewport: VIEWPORT,
          camera: {
            panBy: (dx: number, dy: number) => {
              view.value = {
                ...view.value,
                x: view.value.x + dx,
                y: view.value.y + dy,
              };
            },
          },
          size: SIZE,
        }),
    });
    const host = document.createElement("div");
    document.body.append(host);
    app.mount(host);
    await nextTick();
    const surface = defined(host.querySelector<SVGSVGElement>("svg"));
    surface.getBoundingClientRect = () => new DOMRect(30, 40, 200, 140);
    const press = async (type: string) => {
      const event = new MouseEvent(type, {
        clientX: 30 + 130,
        clientY: 40 + 70,
        bubbles: true,
        cancelable: true,
      });
      Object.defineProperty(event, "pointerId", { value: 1 });
      surface.dispatchEvent(event);
      await nextTick();
    };

    await press("pointerdown");
    const placed = view.value;
    for (let move = 0; move < 4; move += 1) await press("pointermove");

    expect(view.value.x).toBeCloseTo(placed.x);
    expect(view.value.y).toBeCloseTo(placed.y);
  });
});
