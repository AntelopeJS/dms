import {
  computed,
  onBeforeUnmount,
  ref,
  shallowRef,
  watch,
  type Ref,
} from "vue";
import { useResizeObserver, useTimeoutFn } from "@vueuse/core";
import { isReducedMotionActive } from "../../../utils/reducedMotion";
import {
  zoomAt,
  zoomFloor,
  ZOOM_STEP,
  type CanvasView,
  type ViewportPoint,
  type ViewportSize,
} from "../../../components/flow-canvas/canvasCamera";
import {
  fitClear,
  framesBounds,
  revealCamera,
  type OverviewFrame,
} from "../../utils/mockupOverview";
import type { PreviewRect } from "../../utils/blockPreviewMessages";
import {
  roomOf,
  type CanvasCover,
  type ViewportRoom,
} from "../../utils/canvasRoom";
import type { ClientPoint } from "./useMockupPins";

/** Marks what floats over a canvas, as the toolbar does: a fit shows what it fits clear of it. Its value is `corner` on a box in a corner, which {@link fitClear} leaves beside what it fits when there is room. */
export const CANVAS_COVER_ATTRIBUTE = "data-dms-canvas-cover";

const EASE_MS = 220;

const REST_MS = 250;

/** What the floating toolbar's zoom reads and drives, on any canvas. */
export interface CanvasZoom {
  camera: Readonly<Ref<CanvasView>>;
  /** One step in or out, around the middle of the viewport. */
  step: (direction: 1 | -1) => void;
  /** Zooms to 100%, around the middle of the viewport. */
  reset: () => void;
  /** Shows every frame, and keeps showing them all as their sizes come in, until the camera is moved. */
  fitAll: () => void;
}

/** A pannable, zoomable canvas of frames: the Overview's pages, the Design system's board and cards. */
export interface CanvasCamera extends CanvasZoom {
  /** Whether the camera is moving: from a move until it has been still for a while. */
  isMoving: Readonly<Ref<boolean>>;
  panBy: (dx: number, dy: number) => void;
  /** Zooms by `factor` around a point of the screen, or the middle of the viewport. */
  zoomBy: (factor: number, client?: ClientPoint) => void;
  /** Pans the least that shows the frame `id`. */
  reveal: (id: string) => void;
  /** Pans the least that shows a rect of the canvas, with the reveal's room around it. */
  revealRect: (rect: PreviewRect) => void;
  /** Eases to the frame `id` alone, as large as it fits, never past 100%. */
  focus: (id: string) => void;
  /** Eases to a rect of the canvas, as large as it fits clear of what floats over it with the reveal's room around it, never past `maxZoom`; false while the viewport has no size. */
  fit: (rect: PreviewRect, maxZoom?: number) => boolean;
  /** Hands the camera the element its frames are drawn in, or null once it is gone. */
  attach: (element: Element | null) => void;
}

/** What the minimap of a canvas reads of it: every frame of its world, where its camera looks from, the size of its viewport, and the pan a click on the minimap drives. */
export interface MinimapCanvas extends Pick<CanvasCamera, "camera" | "panBy"> {
  frames: Readonly<Ref<readonly OverviewFrame[]>>;
  viewport: Readonly<Ref<ViewportSize>>;
}

interface CanvasCameraOptions {
  /** The mockup the canvas belongs to: its camera is kept by mockup and by canvas. */
  mockup: string;
  /** Which canvas of the mockup this is, such as the Overview. */
  canvas: string;
  /** Whether the canvas is on screen: a fit waits for it. */
  isOpen: Readonly<Ref<boolean>>;
  frames: Readonly<Ref<readonly OverviewFrame[]>>;
  /** The room kept between the viewport's edges and the frames a fit shows. */
  fitPadding: Readonly<Ref<number>>;
  /** The room kept around a frame a reveal or a focus shows. */
  revealPadding: number;
  /** The box a fit keeps whole, in place of the frames' bounds, when a canvas draws more than its frames. */
  bounds?: () => PreviewRect | undefined;
  /** What a fit shows, in place of the frames' bounds; the frames still tell when to fit again. None while it cannot tell yet. */
  fitView?: (room: ViewportRoom) => CanvasView | undefined;
}

function between(
  from: CanvasView,
  to: CanvasView,
  progress: number,
): CanvasView {
  const at = (start: number, end: number) => start + (end - start) * progress;
  return {
    x: at(from.x, to.x),
    y: at(from.y, to.y),
    zoom: at(from.zoom, to.zoom),
  };
}

function useCamera(camera: Ref<CanvasView>) {
  let easing: number | undefined;
  let target = camera.value;

  function stop(): void {
    if (easing !== undefined) cancelAnimationFrame(easing);
    easing = undefined;
  }

  function jump(next: CanvasView): void {
    stop();
    camera.value = next;
  }

  function ease(next: CanvasView): void {
    if (isReducedMotionActive()) {
      jump(next);
      return;
    }
    stop();
    target = next;
    const from = camera.value;
    const start = performance.now();
    const frame = (now: number) => {
      const progress = Math.min(1, (now - start) / EASE_MS);
      camera.value = between(from, next, 1 - (1 - progress) ** 3);
      easing = progress < 1 ? requestAnimationFrame(frame) : undefined;
    };
    easing = requestAnimationFrame(frame);
  }

  onBeforeUnmount(stop);

  return {
    camera,
    jump,
    ease,
    /** Where the camera is going, or stands once it is still. */
    aim: () => (easing === undefined ? camera.value : target),
  };
}

/** The element the frames are drawn in, its size, the room nothing floats over, and where a point of the screen falls on it. */
export function useCanvasViewport() {
  const element = shallowRef<HTMLElement>();
  const size = ref<ViewportSize>({ width: 0, height: 0 });
  useResizeObserver(element, ([entry]) => {
    size.value = {
      width: entry?.contentRect.width ?? 0,
      height: entry?.contentRect.height ?? 0,
    };
  });
  function covers(): CanvasCover[] {
    const box = element.value?.getBoundingClientRect();
    if (!box) return [];
    return [...document.querySelectorAll(`[${CANVAS_COVER_ATTRIBUTE}]`)].map(
      (cover) => {
        const rect = cover.getBoundingClientRect();
        return {
          x: rect.left - box.left,
          y: rect.top - box.top,
          width: rect.width,
          height: rect.height,
          isCorner: cover.getAttribute(CANVAS_COVER_ATTRIBUTE) === "corner",
        };
      },
    );
  }

  return {
    size,
    hasSize: computed(() => size.value.width > 0 && size.value.height > 0),
    attach: (next: Element | null) => {
      element.value =
        next !== null && next instanceof HTMLElement ? next : undefined;
    },
    /** The boxes that float over the viewport, measured now: a toolbar can change size. */
    covers,
    /** The part of the viewport no cover floats over. */
    room: (): ViewportRoom => roomOf(size.value, covers()),
    middle: (): ViewportPoint => ({
      x: size.value.width / 2,
      y: size.value.height / 2,
    }),
    toViewport: (client: ClientPoint): ViewportPoint => {
      const box = element.value?.getBoundingClientRect();
      return { x: client.x - (box?.left ?? 0), y: client.y - (box?.top ?? 0) };
    },
  };
}

export type CanvasViewport = ReturnType<typeof useCanvasViewport>;

/** The camera and the two flags that follow it, kept by mockup and by canvas outside the viewer. */
function useKeptCamera(options: CanvasCameraOptions) {
  const key = (name: string) =>
    `dms.mockup.${options.canvas}.${name}:${options.mockup}`;
  return {
    ...useCamera(
      useDmsState<CanvasView>(key("camera"), () => ({ x: 0, y: 0, zoom: 1 })),
    ),
    isFitted: useDmsState<boolean>(key("fitted"), () => true),
  };
}

/**
 * The camera and what moves it. It starts with every frame fitted, and
 * fitting them again keeps them fitted, the camera following their bounds as
 * sizes come in, until anything else moves it; the controls and the keyboard
 * ease it, the pointer moves it at once. It stays where it is while the
 * canvas is closed, and it is kept by mockup and by canvas, outside the viewer, which the
 * dashboard builds again on a step of the browser's history. The camera is
 * moving from a move until it has been still for {@link REST_MS}.
 */
export function useCanvasCamera(
  options: CanvasCameraOptions,
  viewport: CanvasViewport = useCanvasViewport(),
): CanvasCamera & { viewport: CanvasViewport } {
  const { frames, isOpen, fitPadding, revealPadding } = options;
  const { camera, jump, ease, aim, isFitted } = useKeptCamera(options);
  const isMoving = ref(false);
  const rest = useTimeoutFn(
    () => {
      isMoving.value = false;
    },
    REST_MS,
    { immediate: false },
  );

  const boundsOf = options.bounds ?? (() => framesBounds(frames.value));

  function fitted(): CanvasView | undefined {
    if (!viewport.hasSize.value) return undefined;
    if (options.fitView) return options.fitView(viewport.room());
    const bounds = boundsOf();
    return (
      bounds &&
      fitClear(bounds, viewport.size.value, viewport.covers(), {
        padding: fitPadding.value,
        margin: revealPadding,
      })
    );
  }

  watch(
    [
      isOpen,
      viewport.hasSize,
      () => viewport.size.value.width,
      () => viewport.size.value.height,
      boundsOf,
    ],
    () => {
      const next = isFitted.value && isOpen.value ? fitted() : undefined;
      if (next) jump(next);
    },
  );

  function moved(next: CanvasView, isEased = false): void {
    isFitted.value = false;
    isMoving.value = true;
    rest.start();
    if (isEased) ease(next);
    else jump(next);
  }

  const frameOf = (id: string) =>
    viewport.hasSize.value
      ? frames.value.find((entry) => entry.id === id)
      : undefined;

  function fit(rect: PreviewRect, maxZoom?: number): boolean {
    if (!viewport.hasSize.value) return false;
    const next = fitClear(rect, viewport.size.value, viewport.covers(), {
      padding: revealPadding,
      margin: revealPadding,
      maxZoom,
    });
    moved(next, true);
    return true;
  }

  function revealRect(rect: PreviewRect): void {
    if (!viewport.hasSize.value) return;
    const next = revealCamera(
      camera.value,
      rect,
      viewport.room(),
      revealPadding,
    );
    if (next.x !== camera.value.x || next.y !== camera.value.y) {
      moved(next, true);
    }
  }

  const zoomed = (
    zoom: number,
    at: ViewportPoint,
    from = camera.value,
  ): CanvasView => zoomAt(from, zoom, at, zoomFloor(fitted()));

  return {
    camera,
    isMoving,
    viewport,
    attach: viewport.attach,
    panBy: (dx, dy) =>
      moved({
        ...camera.value,
        x: camera.value.x + dx,
        y: camera.value.y + dy,
      }),
    zoomBy: (factor, client) => {
      const at = client ? viewport.toViewport(client) : viewport.middle();
      moved(zoomed(camera.value.zoom * factor, at));
    },
    step: (direction) => {
      const from = aim();
      const zoom = from.zoom * ZOOM_STEP ** direction;
      moved(zoomed(zoom, viewport.middle(), from), true);
    },
    reset: () => {
      moved(zoomed(1, viewport.middle()), true);
    },
    fitAll: () => {
      const next = fitted();
      isFitted.value = true;
      if (next) ease(next);
    },
    reveal: (id) => {
      const frame = frameOf(id);
      if (frame) revealRect(frame.rect);
    },
    revealRect,
    focus: (id) => {
      const frame = frameOf(id);
      if (frame) fit(frame.rect);
    },
    fit,
  };
}
