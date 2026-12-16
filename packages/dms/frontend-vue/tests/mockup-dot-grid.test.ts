// @vitest-environment jsdom
import { createApp, h, nextTick, type App } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import FlowCanvas from "../layers/dms-ui/app/components/flow-canvas/FlowCanvas.vue";
import { defined } from "./helpers/defined";
import { styleLayers, worldDots } from "./helpers/dot-grid";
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

/** The dot a background draws, read back from its radial gradient. */
function tileDot(style: CSSStyleDeclaration) {
  const [, cx, cy, fill, r] =
    /radial-gradient\(circle at ([\d.]+)px ([\d.]+)px, (.+) ([\d.]+)px, transparent/.exec(
      style.backgroundImage,
    ) ?? ["", "", "", "", ""];
  const [width, height] = style.backgroundSize.split(" ");
  return {
    width: String(Number.parseFloat(width ?? "")),
    height: String(Number.parseFloat(height ?? "")),
    r,
    cx,
    cy,
    fill,
  };
}

const hasGrid = (element: HTMLElement) =>
  element.style.backgroundImage.includes("radial-gradient");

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

  it("keeps the Overview's dots on the world's 24px cells as its camera pans and zooms, and draws none on its frames (fails when the grid stays still, or slides against the frames, while the canvas pans or zooms)", async () => {
    ({ viewer } = await mountOverviewViewer(3, undefined, {}));
    const driver = overviewDriver(() => defined(viewer));
    await driver.measure();

    const middleOfCell = (value: number) =>
      Math.abs((value - 12) / 24 - Math.round((value - 12) / 24)) < 1e-6;
    const expectGridAt = () => {
      const dots = worldDots(
        styleLayers(defined(driver.overview()).style),
        driver.camera(),
        600,
      );
      expect(dots.length).toBeGreaterThan(0);
      expect(
        dots.filter((dot) => !middleOfCell(dot.x) || !middleOfCell(dot.y)),
      ).toEqual([]);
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
    const dot = tileDot(flat);

    expect(dot).toEqual({
      width: pattern.getAttribute("width"),
      height: pattern.getAttribute("height"),
      r: circle.getAttribute("r"),
      cx: circle.getAttribute("cx"),
      cy: circle.getAttribute("cy"),
      fill: circle.getAttribute("fill"),
    });
    const [, shift] = /translate\(-([\d.]+),/.exec(
      pattern.getAttribute("patternTransform") ?? "",
    ) ?? ["", "NaN"];
    expect(flat.backgroundPosition).toBe(`-${shift}px -${shift}px`);
  });
});
