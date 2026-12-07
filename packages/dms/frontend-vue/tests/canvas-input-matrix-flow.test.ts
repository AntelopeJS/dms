// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  CANVAS_CASES,
  judge,
  type CanvasCase,
  type CanvasHarness,
} from "./helpers/canvas-input";
import { mountFlowCanvas } from "./helpers/canvas-input-engines";

interface Canvas {
  name: string;
  mount: () => Promise<{ harness: CanvasHarness }>;
}

const CANVASES: readonly Canvas[] = [
  {
    name: "a Vue Flow canvas",
    mount: () => mountFlowCanvas(),
  },
  {
    name: "a Vue Flow canvas on macOS",
    mount: () => mountFlowCanvas({ isMac: true }),
  },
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
