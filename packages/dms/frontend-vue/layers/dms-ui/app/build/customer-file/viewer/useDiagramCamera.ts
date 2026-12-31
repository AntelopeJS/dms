import { onBeforeUnmount, onMounted, type Ref, ref, shallowRef } from "vue";
import {
  type CanvasView,
  type ViewportPoint,
  type ViewportSize,
  ZOOM_STEP,
  zoomAt,
  zoomFloor,
} from "../../../components/flow-canvas/canvasCamera";
import { wheelIntent } from "../../../components/flow-canvas/canvasWheel";
import type { PreviewRect } from "../../utils/blockPreviewMessages";
import { fitCamera, revealCamera } from "../../utils/mockupOverview";

const FIT_PADDING = { wide: 72, narrow: 44, narrowUnder: 640 } as const;

const DRAG_START_PX = 4;

function middleOf(points: readonly ViewportPoint[]): ViewportPoint {
  const sum = points.reduce(
    (total, { x, y }) => ({ x: total.x + x, y: total.y + y }),
    { x: 0, y: 0 },
  );
  return { x: sum.x / points.length, y: sum.y / points.length };
}

function spreadOf([first, second]: readonly ViewportPoint[]): number {
  return first && second
    ? Math.hypot(first.x - second.x, first.y - second.y)
    : 0;
}

/** The view of `box` that shows all of it in `size`, and the one a camera starts from: its top left corner at `leastFitZoom` when all of it shows smaller. */
function fittedViews(
  box: PreviewRect,
  size: ViewportSize,
  leastFitZoom: number,
) {
  const isNarrow = size.width < FIT_PADDING.narrowUnder;
  const padding = isNarrow ? FIT_PADDING.narrow : FIT_PADDING.wide;
  const whole = fitCamera(box, size, padding);
  const start: CanvasView =
    whole.zoom >= leastFitZoom
      ? whole
      : {
          zoom: leastFitZoom,
          x: padding - box.x * leastFitZoom,
          y: padding - box.y * leastFitZoom,
        };
  return { whole, start };
}

/**
 * Where the diagram looks from: a wheel or a drag pans it, Ctrl or ⌘ and the
 * wheel or two fingers zoom it, as the Studio's canvases do. It shows every
 * page until the reader moves it, or, past `leastFitZoom`, its top left
 * corner at that zoom, as a long flow starts. The click a drag ends with
 * opens nothing.
 */
export function useDiagramCamera(
  viewport: Readonly<Ref<HTMLElement | undefined>>,
  bounds: () => PreviewRect | undefined,
  { leastFitZoom = 0 }: { leastFitZoom?: number } = {},
) {
  const camera = shallowRef<CanvasView>({ x: 0, y: 0, zoom: 1 });
  const isDragging = ref(false);
  const pressed = new Map<number, ViewportPoint>();
  let size: ViewportSize = { width: 0, height: 0 };
  let hasMoved = false;
  let floor = zoomFloor(undefined);

  function show(pick: "whole" | "start"): void {
    const box = bounds();
    if (!box || !size.width || !size.height) return;
    const view = fittedViews(box, size, leastFitZoom);
    hasMoved = false;
    floor = zoomFloor(view.whole);
    camera.value = view[pick];
  }

  function move(view: CanvasView): void {
    hasMoved = true;
    camera.value = view;
  }

  const panBy = (dx: number, dy: number) =>
    move({
      ...camera.value,
      x: camera.value.x + dx,
      y: camera.value.y + dy,
    });

  const zoomBy = (factor: number, at: ViewportPoint) =>
    move(zoomAt(camera.value, camera.value.zoom * factor, at, floor));

  const pointOf = (event: { clientX: number; clientY: number }) => {
    const box = viewport.value?.getBoundingClientRect();
    return {
      x: event.clientX - (box?.left ?? 0),
      y: event.clientY - (box?.top ?? 0),
    };
  };

  function onWheel(event: WheelEvent): void {
    event.preventDefault();
    const intent = wheelIntent(event, size);
    if (intent.kind === "pan") panBy(intent.dx, intent.dy);
    else zoomBy(intent.factor, pointOf(event));
  }

  function onPointerdown(event: PointerEvent): void {
    if (event.button !== 0) return;
    if (!pressed.size) isDragging.value = false;
    pressed.set(event.pointerId, pointOf(event));
  }

  function onPointermove(event: PointerEvent): void {
    const from = pressed.get(event.pointerId);
    if (!from) return;
    const isReleasedOutside =
      event.pointerType === "mouse" && event.buttons === 0;
    if (isReleasedOutside) {
      pressed.delete(event.pointerId);
      return;
    }
    const to = pointOf(event);
    if (!isDragging.value) {
      const moved = Math.hypot(to.x - from.x, to.y - from.y);
      if (pressed.size === 1 && moved < DRAG_START_PX) return;
      isDragging.value = true;
      viewport.value?.setPointerCapture(event.pointerId);
    }
    const before = [...pressed.values()];
    pressed.set(event.pointerId, to);
    const after = [...pressed.values()];
    const start = middleOf(before);
    const end = middleOf(after);
    panBy(end.x - start.x, end.y - start.y);
    const spread = spreadOf(before);
    if (spread) zoomBy(spreadOf(after) / spread, end);
  }

  function onPointerup(event: PointerEvent): void {
    pressed.delete(event.pointerId);
  }

  function onClickCapture(event: MouseEvent): void {
    if (!isDragging.value) return;
    isDragging.value = false;
    event.stopPropagation();
  }

  const observer = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    if (!width || !height) return;
    size = { width, height };
    if (!hasMoved) show("start");
  });
  onMounted(() => {
    if (!viewport.value) return;
    observer.observe(viewport.value);
    viewport.value.addEventListener("wheel", onWheel, { passive: false });
  });
  onBeforeUnmount(() => observer.disconnect());

  return {
    camera,
    isDragging,
    /** Shows everything. */
    fit: () => show("whole"),
    /** Shows the view it starts from. */
    reset: () => show("start"),
    step: (direction: 1 | -1) =>
      zoomBy(ZOOM_STEP ** direction, { x: size.width / 2, y: size.height / 2 }),
    /** Pans the least that shows `rect`: a page the Tab key reached. */
    reveal: (rect: PreviewRect): void =>
      move(revealCamera(camera.value, rect, size, FIT_PADDING.wide)),
    listeners: {
      onPointerdown,
      onPointermove,
      onPointerup,
      onPointercancel: onPointerup,
      onClickCapture,
    },
  };
}
