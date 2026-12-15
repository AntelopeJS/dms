// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { dotGridStyle } from "../layers/dms-ui/app/entries/utils/dotGrid";
import { pointerOn } from "./helpers/canvas-input";
import {
  mountFlowCanvas,
  type MountedFlowCanvas,
} from "./helpers/canvas-input-engines";
import { defined } from "./helpers/defined";
import { flowLayers, styleLayers, type DrawnLayer } from "./helpers/dot-grid";

let mounted: MountedFlowCanvas | undefined;

afterEach(() => {
  mounted?.harness.unmount();
  mounted = undefined;
  document.documentElement.classList.remove("dark");
});

/** The layers `dotGridStyle` draws at a view. */
const styleDots = (view: { x: number; y: number; zoom: number }) =>
  styleLayers(dotGridStyle(view));

function expectSameDots(actual: DrawnLayer[], expected: DrawnLayer[]) {
  expect(actual).toHaveLength(expected.length);
  expected.forEach((layer, index) => {
    const drawn = defined(actual[index]);
    expect(drawn.color).toBe(layer.color);
    expect(drawn.step).toBeCloseTo(layer.step, 6);
    expect(drawn.radius).toBeCloseTo(layer.radius, 6);
    expect(drawn.originX).toBeCloseTo(layer.originX, 6);
    expect(drawn.originY).toBeCloseTo(layer.originY, 6);
  });
}

describe.each(["light", "dark"] as const)(
  "the dots of a flow canvas in the %s scheme",
  (scheme) => {
    async function mountMoved() {
      document.documentElement.classList.toggle("dark", scheme === "dark");
      mounted = await mountFlowCanvas({
        props: { controls: false, minimap: false },
      });
      const { harness } = mounted;
      const pointer = pointerOn(harness.box);
      await harness.wheel({ deltaX: 37, deltaY: 53 });
      await harness.wheel({
        deltaY: -20,
        ctrlKey: true,
        clientX: pointer.x,
        clientY: pointer.y,
      });
      return mounted;
    }

    it("are the dots dotGridStyle draws at the same view, at rest (fails when the flow canvas's grid has its own gap, size, colour or phase)", async () => {
      document.documentElement.classList.toggle("dark", scheme === "dark");
      mounted = await mountFlowCanvas({
        props: { controls: false, minimap: false },
      });

      expectSameDots(
        flowLayers(mounted.host),
        styleDots(mounted.harness.camera()),
      );
    });

    it("follow dotGridStyle once the canvas panned and zoomed (fails when the grid stays still, or scales with another zoom than the camera's)", async () => {
      const { host, harness } = await mountMoved();

      expect(harness.camera().zoom).not.toBe(1);
      expectSameDots(flowLayers(host), styleDots(harness.camera()));
    });

    it("draw at 5% the layers dotGridStyle draws, each 24px or more apart (fails when the flow canvas scales Vue Flow's gap by the zoom alone, which packs the dots into a haze)", async () => {
      document.documentElement.classList.toggle("dark", scheme === "dark");
      mounted = await mountFlowCanvas({
        props: { controls: false, minimap: false },
      });
      await mounted.store().setViewport({ x: 37, y: 53, zoom: 0.05 });
      await nextTick();
      const drawn = flowLayers(mounted.host);

      expect(mounted.harness.camera().zoom).toBe(0.05);
      expectSameDots(drawn, styleDots(mounted.harness.camera()));
      for (const layer of drawn) expect(layer.step).toBeGreaterThanOrEqual(24);
    });
  },
);
