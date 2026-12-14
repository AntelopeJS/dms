import { nextTick, type Ref, type ShallowRef } from "vue";
import type { PreviewZoomMessage } from "../../utils/blockPreviewMessages";
import {
  zoomAt,
  zoomFloor,
  ZOOM_STEP,
  type CanvasView,
  type ViewportPoint,
} from "../../../components/flow-canvas/canvasCamera";
import {
  wheelPixels,
  wheelZoomFactor,
} from "../../../components/flow-canvas/canvasWheel";
import { detach } from "../detach";
import type { ClientPoint } from "./useMockupPins";

interface PageZoomOptions {
  /** The canvas the frame is drawn in, which scrolls. */
  canvas: Readonly<ShallowRef<HTMLElement | null>>;
  /** The element the frame is drawn in, scaled by the zoom from its top left corner. */
  stage: Readonly<ShallowRef<HTMLElement | null>>;
  /** The zoom chosen; undefined while the frame is fitted. */
  zoom: Ref<number | undefined>;
  /** The zoom the frame is drawn at now. */
  scale: Readonly<Ref<number>>;
  /** The zoom that fits the frame's width in the canvas. */
  fitScale: Readonly<Ref<number>>;
  /** The zoom that shows the whole page, its width and its height, in the canvas. */
  wholePageScale: Readonly<Ref<number>>;
}

/** What zooms the page view: the shared input handler's wheel and pinch over the canvas, the preview's forwarded pinch, and the buttons and the shortcuts. */
export interface MockupPageZoom {
  /** Zooms by `factor` around a point of the screen, or the middle of the canvas. */
  zoomBy: (factor: number, client?: ClientPoint) => void;
  /** One step in or out, around the middle of the canvas. */
  step: (direction: 1 | -1) => void;
  /** Zooms to 100%, around the middle of the canvas. */
  reset: () => void;
  /** Zooms to the largest level, up to 100% and down to 10%, that shows the whole page, from its top. */
  fit: () => void;
  /** Zooms by the wheel turn the preview forwarded, around the pointer it was over. */
  zoomFromFrame: (message: PreviewZoomMessage) => void;
}

/** Where the canvas is on the screen, and where the frame's origin sits in it, which the scroll offsets are part of. */
interface PageCanvasView {
  size: { width: number; height: number };
  origin: CanvasView;
}

/**
 * The page view's zoom, around a point: the frame's origin is placed by the
 * canvas's centring and its scroll offsets, and a zoom that keeps the point
 * under the pointer still sets them once the frame has the new size. The zoom
 * is the shared canvas zoom: its bounds, its wheel factor, and {@link zoomAt}.
 */
export function useMockupPageZoom(options: PageZoomOptions): MockupPageZoom {
  function view(): PageCanvasView | undefined {
    const canvas = options.canvas.value;
    const stage = options.stage.value;
    if (!canvas || !stage) return undefined;
    const box = canvas.getBoundingClientRect();
    const frame = stage.getBoundingClientRect();
    return {
      size: { width: box.width, height: box.height },
      origin: {
        x: frame.left - box.left,
        y: frame.top - box.top,
        zoom: options.scale.value,
      },
    };
  }

  function zoomTo(next: number, at?: ViewportPoint): void {
    const current = view();
    if (!current) return;
    const target = zoomAt(
      current.origin,
      next,
      at ?? { x: current.size.width / 2, y: current.size.height / 2 },
      zoomFloor({ x: 0, y: 0, zoom: options.fitScale.value }),
    );
    options.zoom.value = target.zoom;
    detach(
      nextTick(() => {
        const canvas = options.canvas.value;
        const placed = view();
        if (!canvas || !placed) return;
        canvas.scrollLeft += placed.origin.x - target.x;
        canvas.scrollTop += placed.origin.y - target.y;
      }),
    );
  }

  function toViewport(client: ClientPoint): ViewportPoint {
    const box = options.canvas.value?.getBoundingClientRect();
    return { x: client.x - (box?.left ?? 0), y: client.y - (box?.top ?? 0) };
  }

  function zoomBy(factor: number, client?: ClientPoint): void {
    zoomTo(options.scale.value * factor, client && toViewport(client));
  }

  return {
    zoomBy,
    step: (direction) => zoomTo(options.scale.value * ZOOM_STEP ** direction),
    reset: () => zoomTo(1),
    fit: () => {
      options.zoom.value = options.wholePageScale.value;
      detach(
        nextTick(() => {
          const element = options.canvas.value;
          if (!element) return;
          element.scrollLeft = 0;
          element.scrollTop = 0;
        }),
      );
    },
    zoomFromFrame: (message) => {
      const current = view();
      if (!current) return;
      const { origin } = current;
      zoomTo(
        options.scale.value *
          wheelZoomFactor(
            wheelPixels({ ...message, shiftKey: false }, current.size).y,
          ),
        {
          x: origin.x + message.x * origin.zoom,
          y: origin.y + message.y * origin.zoom,
        },
      );
    },
  };
}
