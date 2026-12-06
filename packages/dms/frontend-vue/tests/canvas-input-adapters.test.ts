// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { pointerOn, type CanvasHarness } from "./helpers/canvas-input";
import {
  mountFlowCanvas,
  mountOverviewCanvas,
  mountPageCanvas,
} from "./helpers/canvas-input-engines";

interface Engine {
  name: string;
  mount: () => Promise<{ harness: CanvasHarness }>;
}

const ENGINES: readonly Engine[] = [
  { name: "the Overview", mount: mountOverviewCanvas },
  { name: "the single page", mount: mountPageCanvas },
  { name: "a Vue Flow canvas", mount: () => mountFlowCanvas() },
];

let mounted: CanvasHarness | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

describe.each(ENGINES)("the adapter of $name", ({ mount }) => {
  it("reads the zoom a pinch moved, within the canvas's bounds (fails when the adapter reads a camera the wheel does not move)", async () => {
    mounted = (await mount()).harness;
    const before = mounted.camera();
    const pointer = pointerOn(mounted.box);

    await mounted.wheel({
      ctrlKey: true,
      deltaY: -40,
      clientX: pointer.x,
      clientY: pointer.y,
    });

    const after = mounted.camera();
    expect(after.zoom).toBeGreaterThan(before.zoom);
    expect(after.zoom).toBeLessThanOrEqual(mounted.bounds.max);
    expect(before.zoom).toBeGreaterThanOrEqual(mounted.bounds.min);
  });

  it("has a toolbar or a minimap to wheel over (fails when the case over the chrome has nothing to dispatch on)", async () => {
    mounted = (await mount()).harness;

    expect(mounted.chrome().length).toBeGreaterThan(0);
  });
});

describe("the Vue Flow adapter on a Mac", () => {
  it("runs under a macOS user agent and puts the real one back (fails when the pinch scale of Vue Flow is never tried on a Mac)", async () => {
    const original = window.navigator.userAgent;
    mounted = (await mountFlowCanvas({ isMac: true })).harness;

    expect(window.navigator.userAgent).toContain("Macintosh");
    mounted.unmount();
    mounted = undefined;

    expect(window.navigator.userAgent).toBe(original);
  });
});
