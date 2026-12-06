import type {
  CanvasView,
  ViewportPoint,
  ViewportSize,
  WorldPoint,
} from "./canvasCamera";

/** A rectangle, in the pixels of the space it is in. */
export interface MinimapRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A frame of the canvas's world, as the minimap draws it. */
export interface MinimapFrame {
  id: string;
  rect: MinimapRect;
}

/** The minimap's outer size in CSS pixels, border included, which every canvas draws it at. */
export const MINIMAP_SIZE: ViewportSize = { width: 200, height: 140 };

/** The room kept between the minimap's edge and what it draws, in minimap pixels. */
export const MINIMAP_PADDING_PX = 8;

/** Where the minimap draws the frames and what the canvas shows, in minimap pixels. */
export interface MinimapLayout {
  frames: MinimapFrame[];
  /** What the canvas shows now. */
  view: MinimapRect;
  /** The world rect the minimap shows: the frames' bounds and the view together. */
  extent: MinimapRect;
  /** Minimap pixels per world pixel. */
  scale: number;
  /** Where the extent's top left corner is on the minimap. */
  origin: ViewportPoint;
}

function union(rects: readonly MinimapRect[]): MinimapRect {
  const left = Math.min(...rects.map((rect) => rect.x));
  const top = Math.min(...rects.map((rect) => rect.y));
  const right = Math.max(...rects.map((rect) => rect.x + rect.width));
  const bottom = Math.max(...rects.map((rect) => rect.y + rect.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** What a canvas looking from `view` through `viewport` shows of its world. */
function visibleWorld(view: CanvasView, viewport: ViewportSize): MinimapRect {
  return {
    x: -view.x / view.zoom,
    y: -view.y / view.zoom,
    width: viewport.width / view.zoom,
    height: viewport.height / view.zoom,
  };
}

/**
 * Lays the frames and the canvas's view out on a minimap of `size`: every
 * frame and the view, together, scaled to fit it with
 * {@link MINIMAP_PADDING_PX} around and centred, so the view stays on the
 * minimap however far the canvas is panned from its frames. The extent takes
 * the view of `extentView`, the canvas's own by default: a drag holds the view
 * it began from, so the same pointer position keeps naming the same world
 * point while the canvas pans under it.
 */
export function minimapLayout(
  frames: readonly MinimapFrame[],
  view: CanvasView,
  viewport: ViewportSize,
  size: ViewportSize,
  extentView: CanvasView = view,
): MinimapLayout {
  const seen = visibleWorld(view, viewport);
  const extent = union([
    visibleWorld(extentView, viewport),
    ...frames.map(({ rect }) => rect),
  ]);
  const room = {
    width: Math.max(1, size.width - MINIMAP_PADDING_PX * 2),
    height: Math.max(1, size.height - MINIMAP_PADDING_PX * 2),
  };
  const scale = Math.min(
    room.width / Math.max(extent.width, 1),
    room.height / Math.max(extent.height, 1),
  );
  const origin = {
    x: (size.width - extent.width * scale) / 2,
    y: (size.height - extent.height * scale) / 2,
  };
  const place = (rect: MinimapRect): MinimapRect => ({
    x: origin.x + (rect.x - extent.x) * scale,
    y: origin.y + (rect.y - extent.y) * scale,
    width: rect.width * scale,
    height: rect.height * scale,
  });
  return {
    frames: frames.map(({ id, rect }) => ({ id, rect: place(rect) })),
    view: place(seen),
    extent,
    scale,
    origin,
  };
}

/** The world point drawn at a point of the minimap. */
export function minimapToWorld(
  layout: MinimapLayout,
  at: ViewportPoint,
): WorldPoint {
  return {
    x: layout.extent.x + (at.x - layout.origin.x) / layout.scale,
    y: layout.extent.y + (at.y - layout.origin.y) / layout.scale,
  };
}

/** The screen pixels to hand a camera's `panBy` to bring `world` to the middle of `viewport`. */
export function panToCenter(
  view: CanvasView,
  viewport: ViewportSize,
  world: WorldPoint,
): ViewportPoint {
  return {
    x: viewport.width / 2 - (view.x + world.x * view.zoom),
    y: viewport.height / 2 - (view.y + world.y * view.zoom),
  };
}
