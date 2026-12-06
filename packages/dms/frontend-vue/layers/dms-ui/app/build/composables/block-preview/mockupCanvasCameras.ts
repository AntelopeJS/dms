import { computed, type Ref, type ShallowRef } from "vue";
import type { CanvasCamera } from "../../../components/flow-canvas/canvasCamera";
import type { MockupOverview } from "./useMockupOverview";
import type { MockupPageZoom } from "./useMockupPageZoom";

/** The Overview's camera, as the shared toolbar and input handler drive a canvas. */
export function overviewCamera(overview: MockupOverview): CanvasCamera {
  return {
    zoom: computed(() => overview.camera.value.zoom),
    panBy: overview.panBy,
    zoomBy: overview.zoomBy,
    step: overview.step,
    fit: overview.fitAll,
    reset: overview.reset,
  };
}

/**
 * The page view's camera: its zoom, and a pan that scrolls the canvas the way
 * the fingers move the page, sideways too once the zoomed frame is wider than
 * the canvas.
 */
export function pageCamera(
  zoom: MockupPageZoom,
  scale: Readonly<Ref<number>>,
  canvas: Readonly<ShallowRef<HTMLElement | null>>,
): CanvasCamera {
  return {
    zoom: scale,
    panBy: (dx, dy) => {
      const element = canvas.value;
      if (!element) return;
      element.scrollLeft -= dx;
      element.scrollTop -= dy;
    },
    zoomBy: zoom.zoomBy,
    step: zoom.step,
    fit: zoom.fit,
    reset: zoom.reset,
  };
}
