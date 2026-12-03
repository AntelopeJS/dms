// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  parsePreviewOutboundMessage,
  PREVIEW_CHANNEL,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import { fillingHeight } from "../layers/dms-ui/app/entries/utils/mockupFrame";
import {
  flush,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

type SizeCallback = (entries: unknown[]) => void;

const sizeCallbacks: SizeCallback[] = [];

class FakeResizeObserver {
  constructor(callback: SizeCallback) {
    sizeCallbacks.push(callback);
  }
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

const FRAME_WIDTH = 1280;
const CANVAS = { left: 100, top: 50, width: 1000, height: 700 };
const PADDING = 24;
const FITTED = CANVAS.width / FRAME_WIDTH;

let viewer: MountedViewer;
let scroll = { left: 0, top: 0 };

function box(left: number, top: number, width: number, height: number) {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  };
}

const canvas = () => {
  const element = viewer.host.querySelector<HTMLElement>(
    "[data-dms-mockup-canvas]",
  );
  if (!element) throw new Error("The viewer drew no canvas");
  return element;
};
const stage = () => {
  const element = viewer.iframe.parentElement;
  if (!element) throw new Error("The preview has no stage");
  return element;
};
const scaleNow = () =>
  Number(/scale\(([\d.]+)\)/.exec(stage().style.transform)?.[1]);

/**
 * Lays the canvas out as a browser would, which jsdom does not: the stage is
 * centred while it is narrower than the canvas, else it starts at the
 * padding, and the scroll offsets move it.
 */
function layOut(): void {
  scroll = { left: 0, top: 0 };
  const element = canvas();
  Object.defineProperty(element, "scrollLeft", {
    configurable: true,
    get: () => scroll.left,
    set: (value: number) => {
      scroll.left = value;
    },
  });
  Object.defineProperty(element, "scrollTop", {
    configurable: true,
    get: () => scroll.top,
    set: (value: number) => {
      scroll.top = value;
    },
  });
  element.getBoundingClientRect = () =>
    box(CANVAS.left, CANVAS.top, CANVAS.width, CANVAS.height);
  stage().getBoundingClientRect = () => {
    const width = FRAME_WIDTH * scaleNow();
    const centring = Math.max(0, (CANVAS.width - width) / 2);
    return box(
      CANVAS.left + PADDING + centring - scroll.left,
      CANVAS.top + PADDING - scroll.top,
      width,
      0,
    );
  };
}

/** The point of the frame's document under a point of the screen. */
function frameAt(client: { x: number; y: number }) {
  const origin = stage().getBoundingClientRect();
  return {
    x: (client.x - origin.left) / scaleNow(),
    y: (client.y - origin.top) / scaleNow(),
  };
}

/** Where a point of the frame's document is on the screen. */
function clientOf(point: { x: number; y: number }) {
  const origin = stage().getBoundingClientRect();
  return {
    x: origin.left + point.x * scaleNow(),
    y: origin.top + point.y * scaleNow(),
  };
}

async function resizeCanvas(width: number, height: number): Promise<void> {
  for (const callback of sizeCallbacks) {
    callback([{ contentRect: { width, height } }]);
  }
  await flush();
}

async function wheelOnCanvas(init: WheelEventInit): Promise<WheelEvent> {
  const event = new WheelEvent("wheel", {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  canvas().dispatchEvent(event);
  await flush();
  return event;
}

const zoomControls = () =>
  viewer.host.querySelector<HTMLElement>('[data-dms-mockup-zoom-scope="page"]');
const percent = () =>
  zoomControls()
    ?.querySelector("[data-dms-mockup-overview-zoom-level]")
    ?.textContent?.trim();

async function clickZoom(control: "in" | "out" | "fit"): Promise<void> {
  zoomControls()
    ?.querySelector<HTMLElement>(
      control === "fit"
        ? "[data-dms-mockup-overview-fit]"
        : `[data-dms-mockup-overview-zoom-${control}]`,
    )
    ?.click();
  await flush();
}

async function mount(): Promise<void> {
  sizeCallbacks.length = 0;
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  stubMockupRuntime();
  viewer = await mountViewer();
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  await resizeCanvas(CANVAS.width, CANVAS.height);
  layOut();
}

beforeEach(mount);

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("zooming the page with the wheel", () => {
  it("zooms around the pointer on Ctrl and the wheel and keeps the point under it where it was (fails when the page zooms around its corner or the scroll is not moved to follow)", async () => {
    const pointer = { x: 700, y: 300 };
    const before = frameAt(pointer);

    const event = await wheelOnCanvas({
      ctrlKey: true,
      deltaY: -20,
      clientX: pointer.x,
      clientY: pointer.y,
    });

    expect(event.defaultPrevented).toBe(true);
    expect(scaleNow()).toBeGreaterThan(FITTED);
    expect(frameAt(pointer).x).toBeCloseTo(before.x, 5);
    expect(frameAt(pointer).y).toBeCloseTo(before.y, 5);
    expect(percent()).toBe(`${Math.round(scaleNow() * 100)}%`);
  });

  it("zooms on ⌘ and the wheel too, and out as well as in (fails when only Ctrl zooms or a downward turn zooms in)", async () => {
    await wheelOnCanvas({
      metaKey: true,
      deltaY: -20,
      clientX: 600,
      clientY: 300,
    });
    const zoomedIn = scaleNow();
    expect(zoomedIn).toBeGreaterThan(FITTED);

    await wheelOnCanvas({
      ctrlKey: true,
      deltaY: 20,
      clientX: 600,
      clientY: 300,
    });
    expect(scaleNow()).toBeLessThan(zoomedIn);
  });

  it("leaves a plain wheel to the canvas's own scroll (fails when the wheel alone zooms or is swallowed)", async () => {
    const event = await wheelOnCanvas({
      deltaY: -20,
      clientX: 700,
      clientY: 300,
    });

    expect(event.defaultPrevented).toBe(false);
    expect(scaleNow()).toBe(FITTED);
    expect(percent()).toBe(`${Math.round(FITTED * 100)}%`);
  });

  it("keeps the preview filling the canvas at the zoom, which the floor it asks for is measured at (fails when the floor stays the fitted one after a zoom)", async () => {
    await clickZoom("in");

    const floors = viewer.posted.flatMap((message) =>
      message.type === "min-height" ? [message.height] : [],
    );
    expect(floors.at(-1)).toBe(fillingHeight(CANVAS.height, scaleNow()));
    expect(scaleNow()).toBeCloseTo(FITTED * 1.5);
  });
});

describe("a page in builder mode cannot be panned", () => {
  it("swallows a horizontal wheel turn, a horizontal swipe and a Shift and wheel turn, which the canvas would scroll sideways, and leaves its scroll where it was (fails when a horizontal gesture reaches the canvas's own scroll)", async () => {
    scroll.left = 30;

    const horizontal = await wheelOnCanvas({ deltaX: 80, deltaY: 0 });
    const swipe = await wheelOnCanvas({ deltaX: -60, deltaY: 10 });
    const shifted = await wheelOnCanvas({ shiftKey: true, deltaY: 120 });

    expect(horizontal.defaultPrevented).toBe(true);
    expect(swipe.defaultPrevented).toBe(true);
    expect(shifted.defaultPrevented).toBe(true);
    expect(scroll.left).toBe(30);
  });

  it("leaves a vertical wheel turn to the canvas, so a long page scrolls down, and a mostly vertical swipe too (fails when every wheel turn is swallowed)", async () => {
    const down = await wheelOnCanvas({ deltaY: 120 });
    const diagonal = await wheelOnCanvas({ deltaX: 5, deltaY: 90 });

    expect(down.defaultPrevented).toBe(false);
    expect(diagonal.defaultPrevented).toBe(false);
  });

  it("clips the canvas sideways and not down, so a page wider than it is never panned, and gives the toolbar room at the bottom (fails when the canvas scrolls sideways, is padded for the old corner controls, or is clipped down)", () => {
    const classes = canvas().classList;

    expect(classes.contains("overflow-x-hidden")).toBe(true);
    expect(classes.contains("overflow-y-auto")).toBe(true);
    expect(classes.contains("pe-20")).toBe(false);
    expect(classes.contains("pb-24")).toBe(true);
  });

  it("still zooms with Ctrl and the wheel, which sets the scroll to keep the point under the pointer, and with the buttons and the fit (fails when swallowing the horizontal gestures takes the zoom with them)", async () => {
    const zoomed = await wheelOnCanvas({
      ctrlKey: true,
      deltaX: 30,
      deltaY: -20,
      clientX: 700,
      clientY: 300,
    });
    expect(zoomed.defaultPrevented).toBe(true);
    expect(scaleNow()).toBeGreaterThan(FITTED);

    await clickZoom("out");
    await clickZoom("fit");
    expect(scaleNow()).toBeCloseTo(FITTED);
  });
});

describe("zooming the page with what the preview forwards", () => {
  it("zooms around the point of the frame the pointer was over and keeps it where it was on the screen (fails when the point is read as a screen point or ignores the scale)", async () => {
    const point = { x: 737, y: 289 };
    const before = clientOf(point);

    await viewer.say({
      type: "zoom",
      deltaX: 0,
      deltaY: -20,
      deltaMode: 0,
      x: point.x,
      y: point.y,
    });

    expect(scaleNow()).toBeGreaterThan(FITTED);
    expect(clientOf(point).x).toBeCloseTo(before.x, 5);
    expect(clientOf(point).y).toBeCloseTo(before.y, 5);
  });

  it("refuses a malformed zoom message and zooms nothing (fails when a string delta or an unknown delta mode is applied)", async () => {
    const source = viewer.iframe.contentWindow;
    for (const fields of [
      { deltaX: 0, deltaY: "up", deltaMode: 0, x: 1, y: 1 },
      { deltaX: 0, deltaY: -20, deltaMode: 7, x: 1, y: 1 },
      { deltaX: 0, deltaY: -20, deltaMode: 0, x: 1 },
      {
        deltaX: 0,
        deltaY: -20,
        deltaMode: 0,
        x: 1,
        y: Number.POSITIVE_INFINITY,
      },
    ]) {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { channel: PREVIEW_CHANNEL, type: "zoom", ...fields },
          source,
        }),
      );
    }
    await flush();

    expect(scaleNow()).toBe(FITTED);
  });

  it("parses a zoom message with every field a finite number and a wheel's delta mode (fails when a field is dropped or an out-of-range mode passes)", () => {
    const zoom = {
      channel: PREVIEW_CHANNEL,
      type: "zoom",
      deltaX: 1,
      deltaY: -2,
      deltaMode: 1,
      x: 30,
      y: 40,
    };

    expect(parsePreviewOutboundMessage(zoom)).toEqual(zoom);
    expect(
      parsePreviewOutboundMessage({ ...zoom, deltaMode: 3 }),
    ).toBeUndefined();
    expect(
      parsePreviewOutboundMessage({ ...zoom, deltaMode: 0.5 }),
    ).toBeUndefined();
    expect(parsePreviewOutboundMessage({ ...zoom, y: "40" })).toBeUndefined();
    expect(
      parsePreviewOutboundMessage({ ...zoom, deltaX: Number.NaN }),
    ).toBeUndefined();
  });
});

describe("fitting the page again", () => {
  it("follows the canvas while fitted and keeps the zoom once one is chosen, and fit goes back to following it (fails when a chosen zoom is overwritten by a resize or fit leaves it where it was)", async () => {
    await resizeCanvas(800, CANVAS.height);
    expect(scaleNow()).toBeCloseTo(800 / FRAME_WIDTH);

    await clickZoom("in");
    const chosen = scaleNow();
    await resizeCanvas(900, CANVAS.height);
    expect(scaleNow()).toBe(chosen);

    await clickZoom("fit");
    expect(scaleNow()).toBeCloseTo(900 / FRAME_WIDTH);
    await resizeCanvas(1100, CANVAS.height);
    expect(scaleNow()).toBeCloseTo(1100 / FRAME_WIDTH);
  });

  it("fits on the shortcut that fits every page in the Overview (fails when the shortcut is dropped in the page view)", async () => {
    await clickZoom("in");
    expect(scaleNow()).toBeGreaterThan(FITTED);

    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "!",
        code: "Digit1",
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    await flush();

    expect(scaleNow()).toBe(FITTED);
  });

  it("steps by one and a half and stops at the zoom's bounds (fails when a step is another factor or the zoom runs past 200%)", async () => {
    await clickZoom("out");
    expect(scaleNow()).toBeCloseTo(FITTED / 1.5);

    for (let step = 0; step < 8; step += 1) await clickZoom("in");
    expect(scaleNow()).toBe(2);
    expect(percent()).toBe("200%");
  });
});

describe("pins at a zoom", () => {
  it("drops a pin where the pointer is on the zoomed frame, in the frame's own pixels (fails when the click is not divided by the zoom)", async () => {
    await clickZoom("in");
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "c" }));
    await flush();

    const at = clientOf({ x: 400, y: 200 });
    viewer.host.querySelector("[data-dms-mockup-pin-capture]")?.dispatchEvent(
      new MouseEvent("click", {
        clientX: at.x,
        clientY: at.y,
        bubbles: true,
      }),
    );
    await flush();

    const draft = viewer.host.querySelector<HTMLElement>(
      "[data-dms-mockup-pin-draft]",
    );
    expect([draft?.style.left, draft?.style.top]).toEqual(["400px", "200px"]);
  });
});
