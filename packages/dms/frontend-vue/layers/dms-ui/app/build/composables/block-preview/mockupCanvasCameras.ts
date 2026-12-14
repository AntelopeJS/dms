import { computed, type Ref, type ShallowRef } from "vue";
import type { CanvasCamera } from "../../../components/flow-canvas/canvasCamera";
import type { CanvasCamera as MockupCamera } from "./useCanvasCamera";
import type { MockupPageZoom } from "./useMockupPageZoom";

/** What a camera of {@link MockupCamera} gives the shared toolbar and input handler to drive. */
type SharedCameraSource = Pick<
  MockupCamera,
  "camera" | "panBy" | "zoomBy" | "step" | "fitAll" | "reset"
>;

/** The camera of any pannable canvas of the mockup, the Overview's or the Design system tab's, as the shared toolbar and input handler drive a canvas. */
export function sharedCamera(source: SharedCameraSource): CanvasCamera {
  return {
    zoom: computed(() => source.camera.value.zoom),
    panBy: source.panBy,
    zoomBy: source.zoomBy,
    step: source.step,
    fit: source.fitAll,
    reset: source.reset,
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
