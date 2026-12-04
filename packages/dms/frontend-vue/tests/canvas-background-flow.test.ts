// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { dotGridStyle } from "../layers/dms-ui/app/entries/utils/dotGrid";
import { pointerOn } from "./helpers/canvas-input";
import {
  mountFlowCanvas,
  type MountedFlowCanvas,
} from "./helpers/canvas-input-engines";
import { defined } from "./helpers/defined";

let mounted: MountedFlowCanvas | undefined;

afterEach(() => {
  mounted?.harness.unmount();
  mounted = undefined;
  document.documentElement.classList.remove("dark");
});

/** One dot of a background as it lands on the screen: the step, the radius, the colour and where the tile starts, from the canvas's top left corner, within one step. */
interface DrawnDot {
  step: number;
  radius: number;
  color: string | null;
  originX: number;
  originY: number;
}

const within = (value: number, step: number) => ((value % step) + step) % step;

/** The dot Vue Flow's `<Background>` draws, read from its SVG pattern. */
function flowDot(host: HTMLElement): DrawnDot {
  const pattern = defined(host.querySelector("pattern"));
  const circle = defined(pattern.querySelector("circle"));
  const step = Number(pattern.getAttribute("width"));
  const [, shift] = /translate\(-([\d.]+),/.exec(
    pattern.getAttribute("patternTransform") ?? "",
  ) ?? ["", "NaN"];
  return {
    step,
    radius: Number(circle.getAttribute("r")),
    color: circle.getAttribute("fill"),
    originX: within(Number(pattern.getAttribute("x")) - Number(shift), step),
    originY: within(Number(pattern.getAttribute("y")) - Number(shift), step),
  };
}

/** The dot `dotGridStyle` draws at a view, read from its tile: the tile's circle scaled with the tile. */
function styleDot(view: { x: number; y: number; zoom: number }): DrawnDot {
  const style = dotGridStyle(view);
  const [, encoded] = /url\("data:image\/svg\+xml,(.*)"\)/.exec(
    style.backgroundImage,
  ) ?? ["", ""];
  const tile = new DOMParser().parseFromString(
    decodeURIComponent(encoded),
    "image/svg+xml",
  );
  const circle = defined(tile.querySelector("circle"));
  const [step] = style.backgroundSize.split(" ").map(Number.parseFloat);
  const [x, y] = style.backgroundPosition.split(" ").map(Number.parseFloat);
  const scale = step / Number(tile.documentElement.getAttribute("width"));
  return {
    step,
    radius: Number(circle.getAttribute("r")) * scale,
    color: circle.getAttribute("fill"),
    originX: within(x, step),
    originY: within(y, step),
  };
}

function expectSameDot(actual: DrawnDot, expected: DrawnDot) {
  expect(actual.color).toBe(expected.color);
  expect(actual.step).toBeCloseTo(expected.step, 6);
  expect(actual.radius).toBeCloseTo(expected.radius, 6);
  expect(actual.originX).toBeCloseTo(expected.originX, 6);
  expect(actual.originY).toBeCloseTo(expected.originY, 6);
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

      expectSameDot(flowDot(mounted.host), styleDot(mounted.harness.camera()));
    });

    it("follow dotGridStyle once the canvas panned and zoomed (fails when the grid stays still, or scales with another zoom than the camera's)", async () => {
      const { host, harness } = await mountMoved();

      expect(harness.camera().zoom).not.toBe(1);
      expectSameDot(flowDot(host), styleDot(harness.camera()));
    });
  },
);
