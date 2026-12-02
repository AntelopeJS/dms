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
  fitCamera,
  framesBounds,
  revealCamera,
  zoomAt,
  zoomFloor,
  type OverviewCamera,
  type OverviewFrame,
  type ViewportPoint,
  type ViewportSize,
} from "../../utils/mockupOverview";
import type { ClientPoint } from "./useMockupPins";

/** How much one step of the zoom buttons zooms. */
const ZOOM_STEP = 1.5;

/** How long the camera eases to where a control sent it. */
const EASE_MS = 220;

/** How long the camera stays still before what follows it does, such as the Overview's live frames: longer than an ease, shorter than a pause to look. */
const REST_MS = 250;

/** A canvas of frames that pans and zooms: where its camera looks, and what moves it. */
export interface CanvasCamera {
  camera: Readonly<Ref<OverviewCamera>>;
  /** Whether the camera is moving: from a move until it has been still for a while. */
  isMoving: Readonly<Ref<boolean>>;
  /** Hands the camera the element its frames are drawn in, or null once it is gone. */
  attach: (element: Element | null) => void;
  panBy: (dx: number, dy: number) => void;
  /** Zooms by `factor` around a point of the screen, or the middle of the viewport. */
  zoomBy: (factor: number, client?: ClientPoint) => void;
  /** One step in or out, around the middle of the viewport. */
  step: (direction: 1 | -1) => void;
  /** Shows every frame, and keeps showing them all as their sizes come in, until the camera is moved. */
  fitAll: () => void;
  /** Pans the least that shows the frame `id`. */
  reveal: (id: string) => void;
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
  /** The room kept between the viewport's edges and a frame a reveal shows. */
  revealPadding: number;
}

/** The camera between `from` and `to`, `progress` of the way. */
function between(
  from: OverviewCamera,
  to: OverviewCamera,
  progress: number,
): OverviewCamera {
  const at = (start: number, end: number) => start + (end - start) * progress;
  return {
    x: at(from.x, to.x),
    y: at(from.y, to.y),
    zoom: at(from.zoom, to.zoom),
  };
}

/** The camera, and its easing to where a control sends it, which reduced motion skips. */
function useCamera(camera: Ref<OverviewCamera>) {
  let easing: number | undefined;

  function stop(): void {
    if (easing !== undefined) cancelAnimationFrame(easing);
    easing = undefined;
  }

  function jump(next: OverviewCamera): void {
    stop();
    camera.value = next;
  }

  function ease(next: OverviewCamera): void {
    if (isReducedMotionActive()) {
      jump(next);
      return;
    }
    stop();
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

  return { camera, jump, ease };
}

/** The element the frames are drawn in, its size, and where a point of the screen falls on it. */
function useViewport() {
  const element = shallowRef<HTMLElement>();
  const size = ref<ViewportSize>({ width: 0, height: 0 });
  useResizeObserver(element, ([entry]) => {
    size.value = {
      width: entry?.contentRect.width ?? 0,
      height: entry?.contentRect.height ?? 0,
    };
  });
  return {
    size,
    hasSize: computed(() => size.value.width > 0 && size.value.height > 0),
    attach: (next: Element | null) => {
      element.value = next instanceof HTMLElement ? next : undefined;
    },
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

export type CanvasViewport = ReturnType<typeof useViewport>;

/**
 * The camera of a canvas and what moves it. It starts with every frame
 * fitted, and fitting them again keeps them fitted, the camera following their
 * bounds as sizes come in, until anything else moves it; the controls and the
 * keyboard ease it, the pointer moves it at once. It stays where it is while
 * the canvas is closed, so a canvas left goes back as it was, and it is kept
 * by mockup and by canvas, outside the viewer, which the dashboard builds
 * again on a step of the browser's history. The camera is moving from a move
 * until it has been still for {@link REST_MS}.
 */
export function useCanvasCamera(
  options: CanvasCameraOptions,
): CanvasCamera & { viewport: CanvasViewport } {
  const { mockup, canvas, isOpen, frames, fitPadding } = options;
  const viewport = useViewport();
  const { camera, jump, ease } = useCamera(
    useDmsState<OverviewCamera>(
      `dms.mockup.${canvas}.camera:${mockup}`,
      () => ({
        x: 0,
        y: 0,
        zoom: 1,
      }),
    ),
  );
  const isFitted = useDmsState<boolean>(
    `dms.mockup.${canvas}.fitted:${mockup}`,
    () => true,
  );
  const isMoving = ref(false);
  const rest = useTimeoutFn(
    () => {
      isMoving.value = false;
    },
    REST_MS,
    { immediate: false },
  );

  function fitted(): OverviewCamera | undefined {
    const bounds = framesBounds(frames.value);
    if (!bounds || !viewport.hasSize.value) return undefined;
    return fitCamera(bounds, viewport.size.value, fitPadding.value);
  }

  watch([isOpen, viewport.hasSize, () => framesBounds(frames.value)], () => {
    const next = isFitted.value && isOpen.value ? fitted() : undefined;
    if (next) jump(next);
  });

  function moved(next: OverviewCamera, isEased = false): void {
    isFitted.value = false;
    isMoving.value = true;
    rest.start();
    if (isEased) ease(next);
    else jump(next);
  }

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
      moved(
        zoomAt(
          camera.value,
          camera.value.zoom * factor,
          at,
          zoomFloor(fitted()),
        ),
      );
    },
    step: (direction) => {
      const zoom = camera.value.zoom * ZOOM_STEP ** direction;
      moved(
        zoomAt(camera.value, zoom, viewport.middle(), zoomFloor(fitted())),
        true,
      );
    },
    fitAll: () => {
      const next = fitted();
      if (!next) return;
      ease(next);
      isFitted.value = true;
    },
    reveal: (id) => {
      const frame = frames.value.find((entry) => entry.id === id);
      if (!frame || !viewport.hasSize.value) return;
      const next = revealCamera(
        camera.value,
        frame.rect,
        viewport.size.value,
        options.revealPadding,
      );
      if (next.x !== camera.value.x || next.y !== camera.value.y) {
        moved(next, true);
      }
    },
  };
}
