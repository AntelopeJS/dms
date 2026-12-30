import { afterEach, describe, expect, it } from "vitest";

/** A rectangle of the screen, as `getBoundingClientRect` reports it. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Where a canvas looks from, read back in screen terms: the world's origin is
 * drawn at (`x`, `y`) from the canvas's top left corner, one world pixel
 * `zoom` screen pixels wide.
 */
export interface CameraReading {
  x: number;
  y: number;
  zoom: number;
}

const CAMERA_TRANSFORM =
  /translate\(([-\d.e]+)(?:px)?,\s*([-\d.e]+)(?:px)?\)\s*scale\(([-\d.e]+)\)/;

/** Parses `{ x, y, zoom }` from a CSS `translate(x, y) scale(zoom)` transform string. */
export function readCamera(transform?: string): CameraReading {
  const [, x, y, zoom] = CAMERA_TRANSFORM.exec(transform ?? "") ?? [];
  return { x: Number(x), y: Number(y), zoom: Number(zoom) };
}

/** One canvas of the product, driven through the wheel and read back through its camera. */
export interface CanvasHarness {
  name: string;
  box: Box;
  /** The zoom range the canvas must keep, which it may widen below when its content fits only there. */
  bounds: { min: number; max: number };
  /** Dispatches a wheel event on `target`, the canvas unless given, and lets the canvas settle. */
  wheel: (init: WheelEventInit, target?: HTMLElement) => Promise<WheelEvent>;
  /** The toolbar and the minimap drawn over the canvas, one element each. */
  chrome: () => HTMLElement[];
  camera: () => CameraReading;
  unmount: () => void;
}

/** What a wheel event lands on: the canvas, or the chrome drawn over it. */
export type Surface = "canvas" | "chrome";

interface Point {
  x: number;
  y: number;
}

/** What the camera must do once the events of a case were dispatched. */
export type Outcome =
  | { kind: "pan"; dx: number; dy: number }
  | { kind: "zoom"; factor: number }
  | { kind: "still" }
  | { kind: "bounded" };

/** One input the canvases must agree on. */
export interface CanvasCase {
  name: string;
  /** The wrong implementation the case fails on. */
  failsWhen: string;
  /** The wheel events in order, each at the pointer. */
  events: readonly WheelEventInit[];
  over?: Surface;
  /** The camera's expected move, given the canvas's height, which a page-sized delta counts in. */
  outcome: (height: number) => Outcome;
  /** Whether the canvas must keep the browser from scrolling or zooming its page for every event. */
  prevents: boolean;
}

const POINTER_AT = { x: 0.6, y: 0.4 } as const;

/** The pointer's place on a canvas of `box`, in client pixels. */
export function pointerOn(box: Box): Point {
  return {
    x: box.left + box.width * POINTER_AT.x,
    y: box.top + box.height * POINTER_AT.y,
  };
}

/** CSS pixels of a wheel line, which a browser counts the same way. */
export const LINE_PX = 16;

/** `delta`, counted in `mode`'s unit, in CSS pixels. */
function inPixels(delta: number, mode: number, height: number): number {
  if (mode === 1) return delta * LINE_PX;
  if (mode === 2) return delta * height;
  return delta;
}

const ZOOM_PER_PIXEL = 1 / 100;
const ZOOM_CLAMP_PX = 25;

/** The factor a zooming wheel turn of `pixels` multiplies the zoom by, per the design: proportional, clamped per event. */
function zoomFactor(pixels: number): number {
  const turned = Math.min(ZOOM_CLAMP_PX, Math.max(-ZOOM_CLAMP_PX, pixels));
  return Math.exp(-turned * ZOOM_PER_PIXEL);
}

function panOf(
  init: WheelEventInit,
): (height: number) => { kind: "pan"; dx: number; dy: number } {
  return (height) => {
    const mode = init.deltaMode ?? 0;
    const sideways = init.shiftKey === true && (init.deltaX ?? 0) === 0;
    const x = sideways ? (init.deltaY ?? 0) : (init.deltaX ?? 0);
    const y = sideways ? 0 : (init.deltaY ?? 0);
    return {
      kind: "pan",
      dx: -inPixels(x, mode, height),
      dy: -inPixels(y, mode, height),
    };
  };
}

function zoomOf(
  inits: readonly WheelEventInit[],
): (height: number) => { kind: "zoom"; factor: number } {
  return (height) => ({
    kind: "zoom",
    factor: inits.reduce(
      (total, init) =>
        total *
        zoomFactor(inPixels(init.deltaY ?? 0, init.deltaMode ?? 0, height)),
      1,
    ),
  });
}

function panCase(name: string, failsWhen: string, init: WheelEventInit) {
  return {
    name,
    failsWhen,
    events: [init],
    outcome: panOf(init),
    prevents: true,
  } satisfies CanvasCase;
}

function zoomCase(
  name: string,
  failsWhen: string,
  events: readonly WheelEventInit[],
) {
  return {
    name,
    failsWhen,
    events,
    outcome: zoomOf(events),
    prevents: true,
  } satisfies CanvasCase;
}

const NOTCH_ZOOMS = "a mouse notch zooms where it should pan";

/** The table of inputs every canvas gets, with the camera's expected move for each. */
export const CANVAS_CASES: readonly CanvasCase[] = [
  panCase(
    "two-finger scroll pans (fractional deltas)",
    "a two-finger scroll zooms the canvas or loses a delta",
    { deltaX: 7.5, deltaY: 12.25, deltaMode: 0 },
  ),
  panCase(
    "two-finger swipe sideways pans",
    "a sideways swipe is swallowed or zooms",
    { deltaX: -60, deltaY: 10.5, deltaMode: 0 },
  ),
  panCase("mouse notch in pixels pans", NOTCH_ZOOMS, {
    deltaY: 100,
    deltaMode: 0,
  }),
  panCase("mouse notch in lines pans", NOTCH_ZOOMS, {
    deltaY: 3,
    deltaMode: 1,
  }),
  panCase("mouse notch in pages pans", NOTCH_ZOOMS, {
    deltaY: 1,
    deltaMode: 2,
  }),
  panCase(
    "Shift and wheel pans sideways",
    "Shift and the wheel zooms, or pans down",
    { deltaY: 100, deltaMode: 0, shiftKey: true },
  ),
  zoomCase(
    "pinch in pixels zooms by exp(-delta/100) around the pointer (0.5)",
    "a pinch zooms at another rate than exp(-delta/100) or around another point",
    [{ ctrlKey: true, deltaY: 0.5, deltaMode: 0 }],
  ),
  zoomCase(
    "pinch in pixels zooms by exp(-delta/100) around the pointer (4.25)",
    "a pinch zooms at another rate than exp(-delta/100) or around another point",
    [{ ctrlKey: true, deltaY: 4.25, deltaMode: 0 }],
  ),
  zoomCase(
    "pinch out zooms in by exp(-delta/100) around the pointer (-3)",
    "a pinch zooms at another rate than exp(-delta/100) or around another point",
    [{ ctrlKey: true, deltaY: -3, deltaMode: 0 }],
  ),
  zoomCase(
    "Ctrl and a notch zooms by the clamped factor",
    "Ctrl and a notch zooms by more than the event's cap",
    [{ ctrlKey: true, deltaY: 100, deltaMode: 0 }],
  ),
  zoomCase(
    "⌘ and a notch zooms in by the clamped factor",
    "⌘ and a notch does not zoom, or zooms by more than the event's cap",
    [{ metaKey: true, deltaY: -100, deltaMode: 0 }],
  ),
  zoomCase(
    "Ctrl and a notch in lines zooms by the clamped factor",
    "a line-counting wheel zooms by its lines, not by pixels",
    [{ ctrlKey: true, deltaY: 3, deltaMode: 1 }],
  ),
  zoomCase(
    "ten pinch events of 1 zoom as one of 10",
    "the zoom depends on how a gesture is cut into events",
    Array.from({ length: 10 }, () => ({
      ctrlKey: true,
      deltaY: 1,
      deltaMode: 0,
    })),
  ),
  zoomCase(
    "one pinch event of 10 zooms as ten of 1",
    "the zoom depends on how a gesture is cut into events",
    [{ ctrlKey: true, deltaY: 10, deltaMode: 0 }],
  ),
  {
    name: "zooming in stays inside the bounds",
    failsWhen: "a long pinch in runs past the largest zoom",
    events: Array.from({ length: 80 }, () => ({
      ctrlKey: true,
      deltaY: -25,
      deltaMode: 0,
    })),
    outcome: () => ({ kind: "bounded" }),
    prevents: true,
  },
  {
    name: "zooming out stays inside the bounds",
    failsWhen: "a long pinch out runs past the smallest zoom",
    events: Array.from({ length: 160 }, () => ({
      ctrlKey: true,
      deltaY: 25,
      deltaMode: 0,
    })),
    outcome: () => ({ kind: "bounded" }),
    prevents: true,
  },
  {
    name: "a wheel over the toolbar or the minimap leaves the camera alone",
    failsWhen: "a scroll over the toolbar or the minimap pans the canvas",
    events: [{ deltaY: 100, deltaMode: 0 }],
    over: "chrome",
    outcome: () => ({ kind: "still" }),
    prevents: false,
  },
  {
    name: "a pinch over the toolbar or the minimap leaves the camera alone and the browser page unzoomed",
    failsWhen:
      "a pinch over the toolbar or the minimap zooms the canvas or is left to the browser's page zoom",
    events: [{ ctrlKey: true, deltaY: -20, deltaMode: 0 }],
    over: "chrome",
    outcome: () => ({ kind: "still" }),
    prevents: true,
  },
];

const EPSILON = 1e-6;

/** The world point drawn at `at`, a point of the canvas from its top left corner. */
function worldAt(camera: CameraReading, at: Point): Point {
  return {
    x: (at.x - camera.x) / camera.zoom,
    y: (at.y - camera.y) / camera.zoom,
  };
}

function near(actual: number, expected: number, epsilon = EPSILON): boolean {
  return (
    Math.abs(actual - expected) <= epsilon * Math.max(1, Math.abs(expected))
  );
}

function show(camera: CameraReading): string {
  return `(${camera.x.toFixed(2)}, ${camera.y.toFixed(2)}) x${camera.zoom.toFixed(4)}`;
}

function checkStill(before: CameraReading, after: CameraReading): string[] {
  const isStill =
    near(after.x, before.x, 1e-9) &&
    near(after.y, before.y, 1e-9) &&
    near(after.zoom, before.zoom, 1e-9);
  return isStill
    ? []
    : [`camera moved ${show(before)} -> ${show(after)}, expected it to stay`];
}

function checkPan(
  outcome: { dx: number; dy: number },
  before: CameraReading,
  after: CameraReading,
): string[] {
  const failures: string[] = [];
  if (!near(after.zoom, before.zoom, 1e-9)) {
    failures.push(
      `zoom changed ${before.zoom.toFixed(4)} -> ${after.zoom.toFixed(4)}, expected a pan`,
    );
  }
  const moved = { dx: after.x - before.x, dy: after.y - before.y };
  if (!near(moved.dx, outcome.dx, 1e-4) || !near(moved.dy, outcome.dy, 1e-4)) {
    failures.push(
      `moved (${moved.dx.toFixed(2)}, ${moved.dy.toFixed(2)}) px, expected (${outcome.dx.toFixed(2)}, ${outcome.dy.toFixed(2)})`,
    );
  }
  return failures;
}

function checkZoom(
  outcome: { factor: number },
  before: CameraReading,
  after: CameraReading,
  at: Point,
): string[] {
  const failures: string[] = [];
  const ratio = after.zoom / before.zoom;
  if (!near(ratio, outcome.factor, 1e-4)) {
    failures.push(
      `zoomed by ${ratio.toFixed(6)}, expected ${outcome.factor.toFixed(6)}`,
    );
  }
  const underBefore = worldAt(before, at);
  const underAfter = worldAt(after, at);
  if (
    Math.abs(underAfter.x - underBefore.x) > 1e-3 ||
    Math.abs(underAfter.y - underBefore.y) > 1e-3
  ) {
    failures.push(
      `the point under the pointer moved (${underBefore.x.toFixed(2)}, ${underBefore.y.toFixed(2)}) -> (${underAfter.x.toFixed(2)}, ${underAfter.y.toFixed(2)})`,
    );
  }
  return failures;
}

function checkBounds(
  after: CameraReading,
  bounds: CanvasHarness["bounds"],
): string[] {
  const isInside =
    after.zoom <= bounds.max + EPSILON && after.zoom >= bounds.min - EPSILON;
  return isInside
    ? []
    : [`zoom ${after.zoom.toFixed(4)} is outside ${bounds.min}..${bounds.max}`];
}

function checkOutcome(
  outcome: Outcome,
  views: { before: CameraReading; after: CameraReading },
  at: Point,
  bounds: CanvasHarness["bounds"],
): string[] {
  const { before, after } = views;
  if (outcome.kind === "still") return checkStill(before, after);
  if (outcome.kind === "pan") return checkPan(outcome, before, after);
  if (outcome.kind === "zoom") return checkZoom(outcome, before, after, at);
  return checkBounds(after, bounds);
}

/** Dispatches the events of `canvasCase` at the pointer, on the canvas or on each element of its chrome. */
async function dispatch(
  harness: CanvasHarness,
  canvasCase: CanvasCase,
): Promise<WheelEvent[]> {
  const pointer = pointerOn(harness.box);
  const targets = canvasCase.over === "chrome" ? harness.chrome() : [undefined];
  const events: WheelEvent[] = [];
  for (const target of targets) {
    for (const init of canvasCase.events) {
      events.push(
        await harness.wheel(
          {
            bubbles: true,
            cancelable: true,
            clientX: pointer.x,
            clientY: pointer.y,
            ...init,
          },
          target,
        ),
      );
    }
  }
  return events;
}

/**
 * Dispatches `canvasCase` on `harness` and compares what the camera did with
 * what the case expects. The failures, one line each; none when it passes.
 */
export async function judge(
  harness: CanvasHarness,
  canvasCase: CanvasCase,
): Promise<string[]> {
  const { box } = harness;
  const pointer = pointerOn(box);
  const at = { x: pointer.x - box.left, y: pointer.y - box.top };
  const before = harness.camera();
  const events = await dispatch(harness, canvasCase);
  const after = harness.camera();
  const failures: string[] = [];
  if (canvasCase.over === "chrome" && !events.length) {
    failures.push("no toolbar or minimap to wheel over");
  }
  const unprevented = events.filter((event) => !event.defaultPrevented);
  if (canvasCase.prevents && unprevented.length) {
    failures.push(
      `${unprevented.length} of ${events.length} wheel events left to the browser (page scroll or page zoom)`,
    );
  }
  failures.push(
    ...checkOutcome(
      canvasCase.outcome(box.height),
      { before, after },
      at,
      harness.bounds,
    ),
  );
  return failures;
}

/** One canvas registered in a matrix test suite. */
export interface CanvasMatrixEntry {
  name: string;
  mount: () => Promise<{ harness: CanvasHarness }>;
}

/** Runs `CANVAS_CASES` against every canvas in `canvases`, unmounting each after its test. */
export function describeCanvases(canvases: readonly CanvasMatrixEntry[]): void {
  let mounted: CanvasHarness | undefined;

  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  describe.each(canvases)("$name", ({ mount }) => {
    it.each(CANVAS_CASES)(
      "$name (fails when $failsWhen)",
      async (canvasCase: CanvasCase) => {
        mounted = (await mount()).harness;

        expect(await judge(mounted, canvasCase)).toEqual([]);
      },
    );
  });
}
