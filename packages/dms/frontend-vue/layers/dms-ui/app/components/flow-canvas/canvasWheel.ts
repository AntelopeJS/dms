import type { ViewportPoint, ViewportSize } from "./canvasCamera";

/** How many screen pixels of wheel turn the zoom by a factor of e. */
const WHEEL_PIXELS_PER_ZOOM = 100;

/** The wheel delta one event may turn the zoom by: a mouse notch zooms one step, a pinch follows the fingers. */
const WHEEL_ZOOM_CLAMP = 25;

const LINE_HEIGHT_PX = 16;

/** `WheelEvent.deltaMode` values, which count in lines and in pages. */
const DELTA_LINE = 1;
const DELTA_PAGE = 2;

/** How much a wheel event moves, in CSS pixels, whatever unit it counts in. */
export function wheelPixels(
  event: Pick<WheelEvent, "deltaX" | "deltaY" | "deltaMode" | "shiftKey">,
  viewport: ViewportSize,
): ViewportPoint {
  const unit =
    event.deltaMode === DELTA_LINE
      ? LINE_HEIGHT_PX
      : event.deltaMode === DELTA_PAGE
        ? viewport.height
        : 1;
  const isSideways = event.shiftKey && event.deltaX === 0;
  return {
    x: (isSideways ? event.deltaY : event.deltaX) * unit,
    y: (isSideways ? 0 : event.deltaY) * unit,
  };
}

/** The factor a zooming wheel turn of `pixels` multiplies the zoom by: up zooms in. */
export function wheelZoomFactor(pixels: number): number {
  const turned = Math.min(
    WHEEL_ZOOM_CLAMP,
    Math.max(-WHEEL_ZOOM_CLAMP, pixels),
  );
  return Math.exp(-turned / WHEEL_PIXELS_PER_ZOOM);
}

/** What a wheel event does to a canvas, the same on every engine. */
export type WheelIntent =
  | {
      kind: "pan";
      /** Screen pixels to hand `panBy`: the content follows the fingers. */
      dx: number;
      dy: number;
    }
  | {
      kind: "zoom";
      /** What to multiply the zoom by: up zooms in. */
      factor: number;
      /** The client point to zoom around: the pointer. */
      at: ViewportPoint;
    };

/** The parts of a wheel event {@link wheelIntent} reads. */
export type WheelInput = Pick<
  WheelEvent,
  | "deltaX"
  | "deltaY"
  | "deltaMode"
  | "shiftKey"
  | "ctrlKey"
  | "metaKey"
  | "clientX"
  | "clientY"
>;

/**
 * Reads a wheel event the one way every canvas does. Ctrl or ⌘ zooms, which a
 * pinch reports as Ctrl: by `exp(-pixels / 100)` of the vertical delta, one
 * event's delta capped, so the zoom follows the fingers and a mouse notch is a
 * step, around the pointer. Anything else pans by the delta in pixels, a
 * line counting 16, a page the viewport's height; Shift turns a vertical
 * delta sideways.
 */
export function wheelIntent(
  event: WheelInput,
  viewport: ViewportSize,
): WheelIntent {
  if (event.ctrlKey || event.metaKey) {
    const moved = wheelPixels(
      {
        deltaX: event.deltaX,
        deltaY: event.deltaY,
        deltaMode: event.deltaMode,
        shiftKey: false,
      },
      viewport,
    );
    return {
      kind: "zoom",
      factor: wheelZoomFactor(moved.y),
      at: { x: event.clientX, y: event.clientY },
    };
  }
  const moved = wheelPixels(event, viewport);
  return { kind: "pan", dx: 0 - moved.x, dy: 0 - moved.y };
}
