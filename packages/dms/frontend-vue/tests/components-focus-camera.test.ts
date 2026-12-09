// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CANVAS_BLOCKS } from "./helpers/component-blocks";
import { flush } from "./helpers/mockup-runtime";
import {
  CANVAS_SIZE,
  FOCUS_COLUMN,
  mountTab,
  type MountedTab,
} from "./helpers/mockup-mode-canvas";

let tab: MountedTab;

const STAGE = "[data-dms-focus-stage]";
const SCOPE = "[data-dms-mockup-zoom-scope]";

async function settle(): Promise<void> {
  for (let round = 0; round < 6; round += 1) await flush();
}

async function click(selector: string): Promise<void> {
  tab.find(selector)?.click();
  await settle();
}

async function inFocus(key: string, init: KeyboardEventInit = {}) {
  tab
    .find(STAGE)
    ?.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, ...init }),
    );
  await settle();
}

async function wheelOnFocus(init: WheelEventInit): Promise<void> {
  tab
    .find(STAGE)
    ?.dispatchEvent(
      new WheelEvent("wheel", { bubbles: true, cancelable: true, ...init }),
    );
  await settle();
}

const center = () =>
  tab.find("[data-dms-focus-center]")?.dataset.dmsFocusCenter ?? null;
const scope = () => tab.find(SCOPE)?.getAttribute("data-dms-mockup-zoom-scope");
const level = () =>
  tab.find("[data-dms-canvas-zoom-level]")?.textContent?.trim();

/** The zoom Focus frames its three columns at: its tall columns shrink to the canvas's height, which the 48px padding leaves. */
const FIT_ZOOM = (CANVAS_SIZE.height - 96) / FOCUS_COLUMN.height;

beforeEach(async () => {
  tab = await mountTab("components", undefined, CANVAS_BLOCKS);
  await tab.openFocus("block:SearchToolbar");
});

afterEach(() => {
  tab.unmount();
});

describe("the camera of Focus", () => {
  it("frames the node and its columns as Focus opens, the node's column in the middle of the canvas (fails when Focus keeps the Overview's camera, or shows its content at natural size)", () => {
    const { x, zoom } = tab.focusCamera();
    const middleOfColumns = FOCUS_COLUMN.left + FOCUS_COLUMN.width / 2;

    expect(zoom).toBeCloseTo(FIT_ZOOM, 5);
    expect(x + middleOfColumns * zoom).toBeCloseTo(CANVAS_SIZE.width / 2, 3);
  });

  it("zooms with the toolbar's buttons and shows the level, leaving the Overview's camera where it was (fails when the buttons drive the hidden Overview camera)", async () => {
    const overview = tab.camera();
    const before = tab.focusCamera();
    const percent = level();

    await click("[data-dms-canvas-zoom-in]");
    const zoomedIn = tab.focusCamera();
    expect(zoomedIn.zoom).toBeGreaterThan(before.zoom);
    expect(level()).not.toBe(percent);
    expect(level()).toBe(`${Math.round(zoomedIn.zoom * 100)}%`);

    await click("[data-dms-canvas-zoom-out]");
    await click("[data-dms-canvas-zoom-out]");
    expect(tab.focusCamera().zoom).toBeLessThan(before.zoom);
    expect(tab.camera()).toEqual(overview);

    await click("[data-dms-canvas-zoom-level]");
    expect(tab.focusCamera().zoom).toBe(1);
  });

  it("scopes the toolbar's zoom to Focus while it is open, and to the Overview again after Escape (fails when the scope stays on the Overview's)", async () => {
    expect(scope()).toBe("components-focus");
    await inFocus("Escape");
    expect(tab.find(STAGE)).toBeNull();
    expect(scope()).toBe("components");
  });

  it("zooms with a pinch or ctrl+wheel around the pointer (fails when the wheel only scrolls)", async () => {
    const before = tab.focusCamera();
    await wheelOnFocus({
      ctrlKey: true,
      deltaY: -300,
      clientX: 300,
      clientY: 300,
    });
    const zoomedIn = tab.focusCamera();
    expect(zoomedIn.zoom).toBeGreaterThan(before.zoom);

    await wheelOnFocus({
      ctrlKey: true,
      deltaY: 600,
      clientX: 300,
      clientY: 300,
    });
    expect(tab.focusCamera().zoom).toBeLessThan(zoomedIn.zoom);
  });

  it("pans with a Hand drag, which Select does not do (fails when a plain drag pans, or the Hand does not)", async () => {
    const start = tab.focusCamera();
    const drag = async (target: Element | null) => {
      const at = (type: string, x: number, y: number) =>
        new MouseEvent(type, {
          clientX: x,
          clientY: y,
          button: 0,
          bubbles: true,
          cancelable: true,
        });
      target?.dispatchEvent(at("pointerdown", 100, 100));
      target?.dispatchEvent(at("pointermove", 160, 130));
      target?.dispatchEvent(at("pointerup", 160, 130));
      await settle();
    };

    await drag(tab.find(STAGE));
    expect(tab.focusCamera()).toEqual(start);

    await click("[data-dms-canvas-tool-hand]");
    await drag(tab.find(`${STAGE} [data-dms-canvas-pan]`));
    expect(tab.focusCamera()).toEqual({
      ...start,
      x: start.x + 60,
      y: start.y + 30,
    });
  });

  it("frames the content again with Fit after a zoom and a pan (fails when Fit only resets the zoom, or leaves the camera where it was)", async () => {
    const framed = tab.focusCamera();
    await click("[data-dms-canvas-zoom-in]");
    await wheelOnFocus({
      ctrlKey: true,
      deltaY: -300,
      clientX: 100,
      clientY: 100,
    });
    expect(tab.focusCamera()).not.toEqual(framed);

    await click("[data-dms-canvas-fit]");
    expect(tab.focusCamera()).toEqual(framed);
  });

  it("frames the next node again when a key steps to it after a zoom (fails when a zoom keeps the camera where it was across a step)", async () => {
    await click("[data-dms-canvas-zoom-in]");
    await click("[data-dms-canvas-zoom-in]");
    const zoomed = tab.focusCamera();

    await inFocus("ArrowRight");
    expect(center()).toBe("block:TableView");
    const stepped = tab.focusCamera();
    expect(stepped.zoom).toBeLessThan(zoomed.zoom);

    await click("[data-dms-canvas-fit]");
    expect(tab.focusCamera()).toEqual(stepped);
  });

  it("frames the content again when the depth changes after a zoom (fails when the depth keeps the user's zoom)", async () => {
    const framed = tab.focusCamera();
    await click("[data-dms-canvas-zoom-in]");
    expect(tab.focusCamera().zoom).toBeGreaterThan(framed.zoom);

    await click('[data-dms-focus-depth="2"]');
    const deeper = tab.focusCamera();
    await click("[data-dms-canvas-fit]");

    expect(deeper.zoom).toBeLessThanOrEqual(framed.zoom);
    expect(tab.focusCamera()).toEqual(deeper);
  });
});

describe("the keys in Focus's canvas", () => {
  describe("Space", () => {
    const space = (target: Element | null, type = "keydown") => {
      const event = new KeyboardEvent(type, {
        key: " ",
        code: "Space",
        bubbles: true,
        cancelable: true,
      });
      target?.dispatchEvent(event);
      return event;
    };
    const grab = (canvas: string) =>
      tab.find(
        `${canvas} .cursor-grab, ${canvas} .cursor-grabbing, ${canvas} [data-dms-canvas-pan]`,
      );

    it("arms Focus's own grab layer from the stage and never the hidden canvas's, and drops it with the key (fails when Space held over Focus drags the canvas underneath, or Focus has no grab layer)", async () => {
      const pressed = space(tab.find(STAGE));
      await settle();
      expect(pressed.defaultPrevented).toBe(true);
      expect(grab(STAGE)).not.toBeNull();
      expect(grab("[data-dms-components-viewport]")).toBeNull();

      space(tab.find(STAGE), "keyup");
      await settle();
      expect(grab(STAGE)).toBeNull();
    });

    it("leaves Space to a node or a step of the path, which it activates (fails when Space over a button of Focus holds the Hand in place of pressing it)", async () => {
      const node = tab.find('[data-dms-focus-node="fields"]');
      node?.focus();
      expect(space(node).defaultPrevented).toBe(false);
      const step = tab.find("[data-dms-focus-step]");
      step?.focus();
      expect(space(step).defaultPrevented).toBe(false);
      await settle();
      expect(grab(STAGE)).toBeNull();
    });
  });

  it("pans with an arrow no link follows, and follows a link with one that has it (fails when Focus swallows every arrow, or the canvas pans where a link was)", async () => {
    const start = tab.focusCamera();
    await inFocus("ArrowDown");
    expect(center()).toBe("block:SearchToolbar");
    expect(tab.focusCamera().y).not.toBe(start.y);
    expect(tab.focusCamera().x).toBe(start.x);

    await inFocus("ArrowLeft");
    expect(center()).toBe("fields");
  });
});
