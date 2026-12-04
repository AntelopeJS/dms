import type { VueFlowStore } from "@vue-flow/core";
import { computed, toValue, type MaybeRefOrGetter } from "vue";
import {
  toWorld,
  ZOOM_STEP,
  type CanvasCamera,
  type CanvasView,
  type ViewportPoint,
} from "./canvasCamera";

/** The padding and the ceiling of the fit, which opens a small graph at its true size. */
export const FLOW_FIT_OPTIONS = { maxZoom: 1, padding: 0.15 } as const;

/**
 * The camera of a Vue Flow canvas, which the shared input handler and the
 * shared toolbar drive. It reads and writes the store's viewport, and clamps
 * every zoom to the store's own `minZoom` and `maxZoom`, which a consumer may
 * set apart from {@link CANVAS_ZOOM}. `fit` replaces the store's fit when the
 * owner frames the graph its own way.
 */
export function useVueFlowCamera(
  store: VueFlowStore,
  options: { fit?: MaybeRefOrGetter<(() => void) | undefined> } = {},
): CanvasCamera {
  function paneBox(): DOMRect {
    return (
      store.vueFlowRef.value?.getBoundingClientRect() ?? new DOMRect(0, 0, 0, 0)
    );
  }

  function view(): CanvasView {
    const { x, y, zoom } = store.viewport.value;
    return { x, y, zoom };
  }

  function show(next: CanvasView): void {
    void store.setViewport(next).catch(() => undefined);
  }

  function zoomAround(zoom: number, at: ViewportPoint): void {
    const current = view();
    const next = Math.min(
      store.maxZoom.value,
      Math.max(store.minZoom.value, zoom),
    );
    const world = toWorld(current, at);
    show({ x: at.x - world.x * next, y: at.y - world.y * next, zoom: next });
  }

  function middle(): ViewportPoint {
    const box = paneBox();
    return { x: box.width / 2, y: box.height / 2 };
  }

  return {
    zoom: computed(() => store.viewport.value.zoom),
    panBy: (dx, dy) => {
      const current = view();
      show({ ...current, x: current.x + dx, y: current.y + dy });
    },
    zoomBy: (factor, at) => {
      const box = paneBox();
      zoomAround(
        view().zoom * factor,
        at ? { x: at.x - box.left, y: at.y - box.top } : middle(),
      );
    },
    step: (direction) =>
      zoomAround(view().zoom * ZOOM_STEP ** direction, middle()),
    fit: () => {
      const ownFit = toValue(options.fit);
      if (ownFit) {
        ownFit();
        return;
      }
      void store.fitView(FLOW_FIT_OPTIONS).catch(() => undefined);
    },
    reset: () => zoomAround(1, middle()),
  };
}
