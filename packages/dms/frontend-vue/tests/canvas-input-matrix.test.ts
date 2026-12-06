// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  CANVAS_CASES,
  judge,
  type CanvasCase,
  type CanvasHarness,
} from "./helpers/canvas-input";
import { mountSharedHandlerCanvas } from "./helpers/canvas-input-engines";

interface Canvas {
  name: string;
  mount: () => Promise<{ harness: CanvasHarness }>;
}

const CANVASES: readonly Canvas[] = [
  {
    name: "the shared handler on a fake camera",
    mount: async () => mountSharedHandlerCanvas(),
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

describe("the matrix itself", () => {
  const find = (name: string) => {
    const found = CANVAS_CASES.find((candidate) => candidate.name === name);
    if (!found) throw new Error(`no case ${name}`);
    return found;
  };

  async function wheelWith(pan: number, zoom: number): Promise<CanvasHarness> {
    const { harness } = mountSharedHandlerCanvas();
    const wheel = harness.wheel;
    let view = { x: 0, y: 0, zoom: 1 };
    return {
      ...harness,
      wheel: async (init, target) => {
        const event = await wheel(init, target);
        view = {
          x: view.x - (init.deltaX ?? 0) * pan,
          y: view.y - (init.deltaY ?? 0) * pan,
          zoom: view.zoom * zoom,
        };
        return event;
      },
      camera: () => view,
    };
  }

  it("fails a canvas that pans by half the delta (fails when the judge only checks the direction of a pan)", async () => {
    mounted = await wheelWith(0.5, 1);

    const failures = await judge(
      mounted,
      find("two-finger scroll pans (fractional deltas)"),
    );

    expect(failures.join("\n")).toContain("expected (-7.50, -12.25)");
  });

  it("fails a canvas that zooms on a plain scroll (fails when the judge lets a zoom stand for a pan)", async () => {
    mounted = await wheelWith(0, 0.99);

    const failures = await judge(
      mounted,
      find("two-finger scroll pans (fractional deltas)"),
    );

    expect(failures.join("\n")).toContain("expected a pan");
  });
});
