import type { Ref } from "vue";

/**
 * How far a canvas zooms out and in: 100% draws its content at its real size.
 * A canvas whose content fits only below `min` zooms out as far as it fits,
 * see {@link zoomFloor}.
 */
export const CANVAS_ZOOM = { min: 0.02, max: 2 } as const;

/** How much one step of a zoom button zooms. */
export const ZOOM_STEP = 1.5;

/** A point of a canvas's viewport, in CSS pixels from its top left corner. */
export interface ViewportPoint {
  x: number;
  y: number;
}

/** A point of a canvas's world, in the content's own pixels. */
export interface WorldPoint {
  x: number;
  y: number;
}

/** The size of a canvas's viewport, in CSS pixels. */
export interface ViewportSize {
  width: number;
  height: number;
}

/** Where a canvas looks from: the world's origin is drawn at viewport point (x, y), one world pixel `zoom` viewport pixels wide. */
export interface CanvasView {
  x: number;
  y: number;
  zoom: number;
}

/** `zoom` in the whole percent a zoom control shows. */
export function zoomPercent(zoom: number): number {
  return Math.round(zoom * 100);
}

/** `zoom` within `floor` and {@link CANVAS_ZOOM}'s `max`. */
export function clampZoom(
  zoom: number,
  floor: number = CANVAS_ZOOM.min,
): number {
  return Math.min(CANVAS_ZOOM.max, Math.max(floor, zoom));
}

/**
 * The least zoom of a canvas that `fit` shows whole: {@link CANVAS_ZOOM}'s
 * `min`, or the fitted zoom when the content fits only below it.
 */
export function zoomFloor(fit: CanvasView | undefined): number {
  return Math.min(CANVAS_ZOOM.min, fit?.zoom ?? CANVAS_ZOOM.min);
}

/** The world point drawn at a viewport point. */
export function toWorld(view: CanvasView, at: ViewportPoint): WorldPoint {
  return {
    x: (at.x - view.x) / view.zoom,
    y: (at.y - view.y) / view.zoom,
  };
}

/** The view at `zoom`, clamped, that keeps the world point under `at` where it is on the viewport. */
export function zoomAt(
  view: CanvasView,
  zoom: number,
  at: ViewportPoint,
  floor: number = CANVAS_ZOOM.min,
): CanvasView {
  const next = clampZoom(zoom, floor);
  const world = toWorld(view, at);
  return { x: at.x - world.x * next, y: at.y - world.y * next, zoom: next };
}

/** What the shared toolbar reads and drives of a canvas: its zoom, in steps, fitted and back to 100%. */
export interface CanvasZoomControls {
  /** Zoom 1 is 100%: screen = origin + world × zoom. */
  zoom: Readonly<Ref<number>>;
  /** One {@link ZOOM_STEP} in or out, around the middle of the canvas. */
  step: (direction: 1 | -1) => void;
  /** The engine's own fit. */
  fit: () => void;
  /** 100%, around the middle of the canvas. */
  reset: () => void;
}

/** What the shared input handler drives of a canvas, whatever engine draws it. */
export interface CanvasCamera extends CanvasZoomControls {
  /** Moves the view by screen pixels the way the fingers do: positive `dx` carries the content to the right. */
  panBy: (dx: number, dy: number) => void;
  /** Zooms by `factor` around a client point, or the middle of the canvas. */
  zoomBy: (factor: number, at?: { x: number; y: number }) => void;
}
