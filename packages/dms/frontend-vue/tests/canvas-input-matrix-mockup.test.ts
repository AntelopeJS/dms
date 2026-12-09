// @vitest-environment jsdom
import { afterEach, describe, it, expect } from "vitest";
import {
  CANVAS_CASES,
  judge,
  type CanvasCase,
  type CanvasHarness,
} from "./helpers/canvas-input";
import {
  mountComponentsCanvas,
  mountDesignCanvas,
  mountOverviewCanvas,
  mountPageCanvas,
} from "./helpers/canvas-input-engines";

interface Canvas {
  name: string;
  mount: () => Promise<{ harness: CanvasHarness }>;
}

const CANVASES: readonly Canvas[] = [
  { name: "the mockup Overview", mount: mountOverviewCanvas },
  { name: "the single page of the mockup", mount: mountPageCanvas },
  { name: "the Components canvas", mount: mountComponentsCanvas },
  { name: "the Design system canvas", mount: mountDesignCanvas },
];

let mounted: CanvasHarness | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

describe.each(CANVASES)("$name", ({ mount }) => {
  it.each(CANVAS_CASES)(
    "$name (fails when $failsWhen)",
    async (canvasCase: CanvasCase) => {
      mounted = (await mount()).harness;

      expect(await judge(mounted, canvasCase)).toEqual([]);
    },
  );
});
