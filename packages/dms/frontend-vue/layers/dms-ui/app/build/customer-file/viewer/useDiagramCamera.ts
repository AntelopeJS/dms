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
import { useEasedCamera } from "../../composables/block-preview/useEasedCamera";
import type { PreviewRect } from "../../utils/blockPreviewMessages";
import { type CanvasCover, canvasCovers, roomOf } from "../../utils/canvasRoom";
import { fitClear, revealCamera } from "../../utils/mockupOverview";

const FIT_PADDING = { wide: 72, narrow: 44, narrowUnder: 640 } as const;

const DRAG_START_PX = 4;

/** The `button` of the middle button, whose drag pans as the Studio's canvases pan. */
const MIDDLE_BUTTON = 1;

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

/** The view of `box` that shows all of it in `size` clear of `covers`, and the one a camera starts from: its top left corner at `leastFitZoom`, clear of them too, when all of it shows smaller. */
function fittedViews(
  box: PreviewRect,
  size: ViewportSize,
  covers: readonly CanvasCover[],
  leastFitZoom: number,
) {
  const isNarrow = size.width < FIT_PADDING.narrowUnder;
  const padding = isNarrow ? FIT_PADDING.narrow : FIT_PADDING.wide;
  const whole = fitClear(box, size, covers, { padding, margin: padding });
  if (whole.zoom >= leastFitZoom) return { whole, start: whole };
  const { x = 0, y = 0 } = roomOf(size, covers);
  const start: CanvasView = {
    zoom: leastFitZoom,
    x: x + padding - box.x * leastFitZoom,
    y: y + padding - box.y * leastFitZoom,
  };
  return { whole, start };
}

interface DragOptions {
  viewport: Readonly<Ref<HTMLElement | undefined>>;
  isDragging: Ref<boolean>;
  pointOf: (event: PointerEvent) => ViewportPoint;
  panBy: (dx: number, dy: number) => void;
  zoomBy: (factor: number, at: ViewportPoint) => void;
}

/**
 * The pointer listeners that move a canvas: one pointer, or the middle
 * button, drags it once it moves past {@link DRAG_START_PX}, and two pan
 * and pinch it. A mouse released outside the canvas lets it go. A drag ends
 * once the click its release makes has gone by, and with no click, as after
 * the middle button or a touch, just after the release.
 */
function dragListeners({
  viewport,
  isDragging,
  pointOf,
  panBy,
  zoomBy,
}: DragOptions) {
  const pressed = new Map<number, ViewportPoint>();

  function onPointerdown(event: PointerEvent): void {
    if (event.button === MIDDLE_BUTTON) event.preventDefault();
    else if (event.button !== 0) return;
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
    if (!isDragging.value || pressed.size) return;
    setTimeout(() => {
      isDragging.value = false;
    });
  }

  return {
    onPointerdown,
    onPointermove,
    onPointerup,
    onPointercancel: onPointerup,
  };
}

/**
 * Where the diagram looks from: a wheel or a drag pans it, a middle-button
 * drag too, Ctrl or ⌘ and the wheel or two fingers zoom it, as the Studio's
 * canvases do, and its controls ease it. It shows every page clear of what
 * floats over it, or, past `leastFitZoom`, its top left corner at that zoom,
 * as a long flow starts, and keeps that view through a resize until the
 * reader moves it; after a fit, it keeps every page in view. The click a
 * drag ends with opens nothing.
 */
export function useDiagramCamera(
  viewport: Readonly<Ref<HTMLElement | undefined>>,
  bounds: () => PreviewRect | undefined,
  { leastFitZoom = 0 }: { leastFitZoom?: number } = {},
) {
  const { camera, jump, ease, aim } = useEasedCamera(
    shallowRef<CanvasView>({ x: 0, y: 0, zoom: 1 }),
  );
  const size = shallowRef<ViewportSize>({ width: 0, height: 0 });
  const isDragging = ref(false);
  let kept: "whole" | "start" | undefined = "start";
  let floor = zoomFloor(undefined);

  const covers = () => (viewport.value ? canvasCovers(viewport.value) : []);

  function show(pick: "whole" | "start", isEased = false): void {
    kept = pick;
    const box = bounds();
    const { width, height } = size.value;
    if (!box || !width || !height) return;
    const view = fittedViews(box, size.value, covers(), leastFitZoom);
    floor = zoomFloor(view.whole);
    if (isEased) ease(view[pick]);
    else jump(view[pick]);
  }

  function move(view: CanvasView, isEased = false): void {
    kept = undefined;
    if (isEased) ease(view);
    else jump(view);
  }

  const middle = () => ({
    x: size.value.width / 2,
    y: size.value.height / 2,
  });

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
    const intent = wheelIntent(event, size.value);
    if (intent.kind === "pan") panBy(intent.dx, intent.dy);
    else zoomBy(intent.factor, pointOf(event));
  }

  const observer = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    if (!width || !height) return;
    size.value = { width, height };
    if (kept) show(kept);
  });
  onMounted(() => {
    if (!viewport.value) return;
    observer.observe(viewport.value);
    viewport.value.addEventListener("wheel", onWheel, { passive: false });
  });
  onBeforeUnmount(() => observer.disconnect());

  return {
    camera,
    /** The size of the viewport, which the minimap draws the view in. */
    size,
    isDragging,
    panBy,
    /** Shows everything, clear of what floats over the canvas. */
    fit: () => show("whole", true),
    /** Shows the view it starts from. */
    start: () => show("start"),
    /** Zooms to 100%, around the middle of the canvas. */
    reset: () => move(zoomAt(aim(), 1, middle(), floor), true),
    step: (direction: 1 | -1) => {
      const from = aim();
      move(
        zoomAt(from, from.zoom * ZOOM_STEP ** direction, middle(), floor),
        true,
      );
    },
    /** Pans the least that shows `rect` clear of what floats over the canvas: a page the Tab key reached. */
    reveal: (rect: PreviewRect): void =>
      move(
        revealCamera(
          camera.value,
          rect,
          roomOf(size.value, covers()),
          FIT_PADDING.wide,
        ),
        true,
      ),
    listeners: dragListeners({ viewport, isDragging, pointOf, panBy, zoomBy }),
  };
}

export type DiagramCamera = ReturnType<typeof useDiagramCamera>;
