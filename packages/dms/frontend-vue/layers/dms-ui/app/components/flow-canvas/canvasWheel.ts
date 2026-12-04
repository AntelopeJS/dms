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
