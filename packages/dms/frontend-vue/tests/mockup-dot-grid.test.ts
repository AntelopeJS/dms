// @vitest-environment jsdom
import { createApp, h, nextTick, type App } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import FlowCanvas from "../layers/dms-ui/app/components/flow-canvas/FlowCanvas.vue";
import { defined } from "./helpers/defined";
import {
  mockupPage,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { mountOverviewViewer, overviewDriver } from "./helpers/mockup-overview";

let viewer: MountedViewer | undefined;
let flowApp: App | undefined;

afterEach(() => {
  viewer?.unmount();
  viewer = undefined;
  flowApp?.unmount();
  flowApp = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const find = (selector: string) =>
  defined(viewer?.host.querySelector<HTMLElement>(selector));

/** The dot a background draws, read back from its SVG tile. */
function tileDot(backgroundImage: string) {
  const [, encoded] = /url\("data:image\/svg\+xml,(.*)"\)/.exec(
    backgroundImage,
  ) ?? ["", ""];
  const tile = new DOMParser().parseFromString(
    decodeURIComponent(encoded),
    "image/svg+xml",
  );
  const svg = tile.documentElement;
  const circle = defined(tile.querySelector("circle"));
  return {
    width: svg.getAttribute("width"),
    height: svg.getAttribute("height"),
    r: circle.getAttribute("r"),
    cx: circle.getAttribute("cx"),
    fill: circle.getAttribute("fill"),
  };
}

const hasGrid = (element: HTMLElement) =>
  element.style.backgroundImage.includes("data:image/svg+xml");

describe("the dot grid of the mockup viewer", () => {
  it("draws the grid around the page in edit mode and in Preview, and never on the page frame (fails when the canvas stays flat, or the grid is drawn on the page)", async () => {
    stubMockupRuntime();
    viewer = await mountViewer();
    await viewer.publish(
      "state",
      mockupState({ pages: [mockupPage({ tree: [] })] }),
    );
    const canvas = find("[data-dms-mockup-canvas]");

    expect(hasGrid(canvas)).toBe(true);
    expect(canvas.classList).toContain("bg-local");
    expect(hasGrid(viewer.iframe)).toBe(false);

    find("[data-dms-mockup-preview-toggle]").click();
    await nextTick();
    expect(hasGrid(find("[data-dms-mockup-canvas]"))).toBe(true);
  });

  it("moves and scales the Overview's grid with its camera, and draws none on its frames (fails when the grid stays still while the canvas pans or zooms)", async () => {
    ({ viewer } = await mountOverviewViewer(3, undefined, { name: "demo" }));
    const driver = overviewDriver(() => defined(viewer));
    await driver.measure();

    const expectGridAt = () => {
      const { x, y, zoom } = driver.camera();
      const style = defined(driver.overview()).style;
      expect(style.backgroundSize).toBe(`${24 * zoom}px ${24 * zoom}px`);
      expect(style.backgroundPosition).toBe(
        `${x - 1 - 12 * zoom}px ${y - 1 - 12 * zoom}px`,
      );
    };
    expectGridAt();

    await driver.wheel({ deltaX: 37, deltaY: 53 });
    expectGridAt();
    await driver.wheel({ deltaY: -120, ctrlKey: true, clientX: 300 });
    expectGridAt();

    for (const frame of driver.findAll("[data-dms-mockup-overview-frame]")) {
      expect(hasGrid(frame)).toBe(false);
    }
  });
});

describe("one grid for the flow canvas and the viewer", () => {
  it("draws the viewer's dot where the flow canvas draws its own, same step, size and colour (fails when one of the two grids changes alone)", async () => {
    stubMockupRuntime();
    viewer = await mountViewer();
    const flat = find("[data-dms-mockup-canvas]").style;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    flowApp = createApp({
      render: () => h(FlowCanvas, { controls: false, fitViewOnInit: false }),
    });
    flowApp.config.globalProperties.$t = (key: string) => key;
    const container = document.createElement("div");
    document.body.append(container);
    flowApp.mount(container);
    await nextTick();

    const pattern = defined(container.querySelector("pattern"));
    const circle = defined(pattern.querySelector("circle"));
    const dot = tileDot(flat.backgroundImage);

    expect(dot).toEqual({
      width: pattern.getAttribute("width"),
      height: pattern.getAttribute("height"),
      r: circle.getAttribute("r"),
      cx: circle.getAttribute("cx"),
      fill: circle.getAttribute("fill"),
    });
    const [, shift] = /translate\(-([\d.]+),/.exec(
      pattern.getAttribute("patternTransform") ?? "",
    ) ?? ["", "NaN"];
    expect(flat.backgroundPosition).toBe(`-${shift}px -${shift}px`);
  });
});
