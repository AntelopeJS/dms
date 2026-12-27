import {
  computed,
  shallowRef,
  toValue,
  unref,
  type ComputedRef,
  type MaybeRef,
  type MaybeRefOrGetter,
} from "vue";
import { useEventListener } from "@vueuse/core";
import { isNumber } from "#dms-core/app/utils/type-check";
import type { CanvasCamera } from "./canvasCamera";
import {
  isControlKey,
  isFieldKey,
  matchCanvasKeys,
  type CanvasKeyId,
} from "./canvasKeys";
import { wheelIntent } from "./canvasWheel";
import type { CanvasTool } from "./useCanvasTool";

/** The `button` of a pointer event of the middle button, which pans the canvas with a drag. */
const MIDDLE_BUTTON = 1;

/** Marks the toolbar and the minimap drawn over a canvas, whose wheel, drag and gesture never reach the canvas's camera. */
export const CANVAS_CHROME_SELECTOR = "[data-dms-canvas-chrome]";

/** Marks content that scrolls on its own, as Vue Flow's own `nowheel` does: a plain wheel over it is left to it. */
const OWN_WHEEL_SELECTOR = ".nowheel";

export interface CanvasInputOptions {
  /** The element the canvas is drawn in, which the wheel, the gestures, the drags and the keys are read on. A key needs it focusable. */
  target: MaybeRefOrGetter<HTMLElement | null | undefined>;
  camera: CanvasCamera;
  tool: CanvasTool;
  /** Whether the engine pans a drag itself, as Vue Flow does: no drag is bound then. */
  pansItself?: boolean;
  /** Whether the keys are read, Space included: false for a canvas whose owner has a key handler of its own. Default true. */
  hasKeys?: boolean;
  /** What ⌘Z does; the key is left alone while there is none. Read at every key press, so a ref may hold it back until the owner has a history. */
  onUndo?: MaybeRef<(() => void) | undefined>;
  /** What ⌘⇧Z and Ctrl+Y do; the key is left alone while there is none. Read at every key press. */
  onRedo?: MaybeRef<(() => void) | undefined>;
}

/** What the input handler lets the canvas show. */
export interface CanvasInput {
  /** Whether a drag is moving the view now. */
  isPanning: ComputedRef<boolean>;
  /** Lets go of a drag in progress, for a canvas that hides under it. */
  cancel: () => void;
}

/** Safari reports a pinch as a gesture event, not as a wheel one. */
interface GestureLikeEvent extends Event {
  scale: number;
  clientX: number;
  clientY: number;
}

function isGestureEvent(event: Event): event is GestureLikeEvent {
  return (
    "scale" in event &&
    isNumber(event.scale) &&
    "clientX" in event &&
    isNumber(event.clientX) &&
    "clientY" in event &&
    isNumber(event.clientY)
  );
}

function isInside(target: EventTarget | null, selector: string): boolean {
  return target instanceof Element && target.closest(selector) !== null;
}

/** Whether a press of the pointer starts a drag of the view: the middle button, or the left one while the Hand is on. */
export function isPanPress(event: PointerEvent, tool: CanvasTool): boolean {
  return (
    event.button === MIDDLE_BUTTON || (event.button === 0 && tool.isHand.value)
  );
}

/** A drag of the view, and where the pointer was last. */
interface Drag {
  pointerId: number;
  x: number;
  y: number;
}

/**
 * The one input handler of every canvas, driving a {@link CanvasCamera}. On
 * `target`, a wheel event pans or zooms as {@link wheelIntent} reads it, and
 * is always prevented, so the browser's own page never zooms or scrolls under
 * the canvas; a Safari pinch zooms by its scale around the gesture. A
 * middle-button drag, and a left drag while the Hand is on, pan the camera
 * unless the engine pans itself. The toolbar and minimap marked
 * {@link CANVAS_CHROME_SELECTOR} are not the canvas: a wheel, a drag or a
 * pinch over them moves nothing, though the browser's page zoom is still
 * held back. With keys on, V and H choose the tool, Shift+1 fits, Shift+0
 * resets to 100%, undo and redo call the owner's, and Space holds the Hand
 * while it is down; a key typed in a field, a dialog or, for Space, a
 * button or a link, is never taken. Space also lets go when the window
 * loses the focus.
 */
export function useCanvasInput(options: CanvasInputOptions): CanvasInput {
  const { camera, tool } = options;
  const drag = shallowRef<Drag>();

  function sizeOf(element: HTMLElement | null | undefined) {
    const box = element?.getBoundingClientRect();
    return { width: box?.width ?? 0, height: box?.height ?? 0 };
  }

  function onWheel(event: WheelEvent): void {
    const isZoom = event.ctrlKey || event.metaKey;
    if (!isZoom && isInside(event.target, OWN_WHEEL_SELECTOR)) return;
    event.preventDefault();
    if (
      isInside(event.target, CANVAS_CHROME_SELECTOR) ||
      isInside(event.target, OWN_WHEEL_SELECTOR)
    ) {
      return;
    }
    const intent = wheelIntent(event, sizeOf(toValue(options.target)));
    if (intent.kind === "pan") camera.panBy(intent.dx, intent.dy);
    else camera.zoomBy(intent.factor, intent.at);
  }

  let gestureScale = 1;

  function onGesture(event: Event): void {
    event.preventDefault();
    if (!isGestureEvent(event)) return;
    if (event.type === "gesturestart") gestureScale = 1;
    if (event.type !== "gesturechange") return;
    const factor = event.scale / gestureScale;
    gestureScale = event.scale;
    if (isInside(event.target, CANVAS_CHROME_SELECTOR)) return;
    camera.zoomBy(factor, { x: event.clientX, y: event.clientY });
  }

  function onPointerDown(event: PointerEvent): void {
    const element = toValue(options.target);
    if (options.pansItself === true || !element) return;
    if (isInside(event.target, CANVAS_CHROME_SELECTOR)) return;
    if (!isPanPress(event, tool)) return;
    event.preventDefault();
    element.focus({ preventScroll: true });
    element.setPointerCapture?.(event.pointerId);
    drag.value = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
    };
  }

  function onPointerMove(event: PointerEvent): void {
    const from = drag.value;
    if (!from || from.pointerId !== event.pointerId) return;
    camera.panBy(event.clientX - from.x, event.clientY - from.y);
    drag.value = { ...from, x: event.clientX, y: event.clientY };
  }

  function onPointerEnd(event: PointerEvent): void {
    if (drag.value?.pointerId === event.pointerId) drag.value = undefined;
  }

  const actions = (): Record<CanvasKeyId, (() => void) | undefined> => ({
    pointer_tool: () => tool.choose("pointer"),
    hand_tool: () => tool.choose("hand"),
    fit_all: () => camera.fit(),
    reset_zoom: () => camera.reset(),
    undo: unref(options.onUndo),
    redo: unref(options.onRedo),
  });

  function onKeydown(event: KeyboardEvent): void {
    if (options.hasKeys === false) return;
    const isTyped = isFieldKey(event.target, toValue(options.target));
    if (event.code === "Space") {
      if (isTyped || isControlKey(event.target)) return;
      event.preventDefault();
      tool.isSpaceHeld.value = true;
      return;
    }
    if (isTyped) return;
    const table = actions();
    const act = matchCanvasKeys(event)
      .map((id) => table[id])
      .find((candidate) => candidate !== undefined);
    if (!act) return;
    event.preventDefault();
    act();
  }

  function releaseSpace(): void {
    tool.isSpaceHeld.value = false;
  }

  useEventListener(options.target, "wheel", onWheel, { passive: false });
  useEventListener(
    options.target,
    ["gesturestart", "gesturechange", "gestureend"],
    onGesture,
    { passive: false },
  );
  useEventListener(options.target, "pointerdown", onPointerDown);
  useEventListener(options.target, "pointermove", onPointerMove);
  useEventListener(options.target, "pointerup", onPointerEnd);
  useEventListener(options.target, "pointercancel", onPointerEnd);
  useEventListener(options.target, "keydown", onKeydown);
  useEventListener("keyup", (event: KeyboardEvent) => {
    if (event.code === "Space") releaseSpace();
  });
  useEventListener("blur", releaseSpace);

  return {
    isPanning: computed(() => drag.value !== undefined),
    cancel: () => {
      drag.value = undefined;
    },
  };
}
