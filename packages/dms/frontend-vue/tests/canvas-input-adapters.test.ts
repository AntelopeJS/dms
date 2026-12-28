// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import type { CanvasHarness } from "./helpers/canvas-input";
import { mountFlowCanvas } from "./helpers/canvas-input-engines";

let mounted: CanvasHarness | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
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
