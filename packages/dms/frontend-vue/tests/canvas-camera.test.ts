import { describe, expect, it } from "vitest";
import {
  CANVAS_ZOOM,
  toWorld,
  zoomAt,
} from "../layers/dms-ui/app/components/flow-canvas/canvasCamera";
import {
  wheelPixels,
  wheelZoomFactor,
} from "../layers/dms-ui/app/components/flow-canvas/canvasWheel";

const VIEWPORT = { width: 1200, height: 800 };

describe("zooming", () => {
  it("keeps the point under the cursor in place (fails when zoom scales around the canvas's corner)", () => {
    const camera = { x: 40, y: -120, zoom: 0.25 };
    const cursor = { x: 700, y: 310 };

    for (const zoom of [0.5, 0.1, 1.7]) {
      const zoomed = zoomAt(camera, zoom, cursor);
      expect(zoomed.zoom).toBe(zoom);
      expect(toWorld(zoomed, cursor).x).toBeCloseTo(toWorld(camera, cursor).x);
      expect(toWorld(zoomed, cursor).y).toBeCloseTo(toWorld(camera, cursor).y);
    }
  });

  it("stops at the least and the most zoom, still around the cursor (fails when the clamp drifts the canvas)", () => {
    const camera = { x: 0, y: 0, zoom: 1 };
    const cursor = { x: 300, y: 200 };

    const out = zoomAt(camera, 0.0001, cursor);
    const zoomedIn = zoomAt(camera, 50, cursor);

    expect(out.zoom).toBe(CANVAS_ZOOM.min);
    expect(zoomedIn.zoom).toBe(CANVAS_ZOOM.max);
    expect(toWorld(out, cursor).x).toBeCloseTo(300);
    expect(toWorld(zoomedIn, cursor).y).toBeCloseTo(200);
  });

  it("zooms in on a wheel turned up and out on one turned down, one mouse notch a bounded step (fails when a notch jumps past the next step)", () => {
    expect(wheelZoomFactor(-4)).toBeGreaterThan(1);
    expect(wheelZoomFactor(4)).toBeLessThan(1);
    expect(wheelZoomFactor(100)).toBe(wheelZoomFactor(1000));
    expect(wheelZoomFactor(100)).toBeGreaterThan(0.7);
  });

  it("reads a wheel counted in lines as pixels, and Shift with a plain wheel as a sideways pan", () => {
    const wheel = (init: Partial<WheelEvent>) => ({
      deltaX: 0,
      deltaY: 0,
      deltaMode: 0,
      shiftKey: false,
      ...init,
    });

    expect(wheelPixels(wheel({ deltaY: 3, deltaMode: 1 }), VIEWPORT)).toEqual({
      x: 0,
      y: 48,
    });
    expect(
      wheelPixels(wheel({ deltaY: 120, shiftKey: true }), VIEWPORT),
    ).toEqual({ x: 120, y: 0 });
  });
});
