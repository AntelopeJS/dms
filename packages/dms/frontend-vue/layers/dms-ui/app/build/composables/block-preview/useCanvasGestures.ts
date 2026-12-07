import {
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  type Ref,
} from "vue";
import { dotGridStyle } from "../../utils/dotGrid";
import { isFieldKey } from "../../../components/flow-canvas/canvasKeys";
import {
  wheelPixels,
  wheelZoomFactor,
} from "../../../components/flow-canvas/canvasWheel";
import {
  ARROW_PAN_FAST_PX,
  ARROW_PAN_PX,
  PAN_DIRECTIONS,
} from "../../utils/mockupOverview";
import type { CanvasCamera } from "./useCanvasCamera";

/** The `button` of a pointer event of the middle button, which pans the canvas with a drag. */
const MIDDLE_BUTTON = 1;

interface CanvasGestureOptions {
  /** The element that takes the gestures and clips the canvas. */
  viewport: Readonly<Ref<HTMLElement | null>>;
  /** The element the camera moves. */
  world: Readonly<Ref<HTMLElement | null>>;
  camera: CanvasCamera;
  /** Whether the canvas is on screen: it stays mounted while hidden, drops a held Space or pan when it hides, takes no Space meanwhile, and takes the focus again when it shows. */
  isOpen: Readonly<Ref<boolean>>;
  /** The CSS custom properties that follow the zoom besides `--dms-zoom`, written with it. */
  zoomProperties?: (zoom: number) => Record<string, string>;
  /** Whether the canvas takes the keyboard itself when it mounts or shows; false when the view around it decides. */
  takesFocus?: boolean;
}

const SPACE_TAKERS = [
  "button",
  "input",
  "select",
  "textarea",
  "a[href]",
  "summary",
  "[contenteditable]",
  "[role=button]",
  "[role=checkbox]",
  "[role=radio]",
  "[role=switch]",
  "[role=tab]",
  "[role=menuitem]",
  "[role=option]",
  "[role=slider]",
  "[role=combobox]",
  "[role=link]",
  "[role=treeitem]",
  "[data-dms-mockup-inspector]",
  "[data-dms-components-inspector]",
].join(", ");

function pansOnSpace(
  target: EventTarget | null,
  canvas: HTMLElement | null,
): boolean {
  if (!(target instanceof Element)) return true;
  if (isFieldKey(target)) return false;
  return (
    canvas?.contains(target) === true || target.closest(SPACE_TAKERS) === null
  );
}

/** The wheel pans the canvas, and with Ctrl or ⌘, or as a pinch, zooms it around the pointer. */
function wheelCamera(
  event: WheelEvent,
  canvas: HTMLElement | null,
  camera: CanvasCamera,
): void {
  event.preventDefault();
  const box = canvas?.getBoundingClientRect();
  const moved = wheelPixels(event, {
    width: box?.width ?? 0,
    height: box?.height ?? 0,
  });
  if (event.ctrlKey || event.metaKey) {
    camera.zoomBy(wheelZoomFactor(moved.y), {
      x: event.clientX,
      y: event.clientY,
    });
  } else {
    camera.panBy(-moved.x, -moved.y);
  }
}

/**
 * The gestures of a canvas that pans and zooms: Space and a drag, a
 * middle-button drag, the wheel or the arrow keys pan it, and Ctrl or ⌘ and
 * the wheel, or a pinch, zoom it around the pointer. The camera is written
 * onto the elements it moves, and onto nothing the template draws: the
 * world's transform, the dot grid behind it, and, when the zoom changed,
 * `--dms-zoom` and the custom properties the canvas derives from it, for the
 * CSS that keeps its pieces at their screen size. A pan costs these writes
 * alone.
 */
export function useCanvasGestures(options: CanvasGestureOptions) {
  const { viewport, world, camera } = options;
  const isSpaceHeld = ref(false);
  const panning = ref<{ pointerId: number; x: number; y: number }>();
  let drawnZoom: number | undefined;

  function drawCamera(): void {
    const element = world.value;
    const canvas = viewport.value;
    if (!element || !canvas) return;
    const { x, y, zoom } = camera.camera.value;
    element.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
    Object.assign(canvas.style, dotGridStyle({ x, y, zoom }));
    if (zoom === drawnZoom) return;
    drawnZoom = zoom;
    element.style.setProperty("--dms-zoom", String(zoom));
    for (const [name, value] of Object.entries(
      options.zoomProperties?.(zoom) ?? {},
    )) {
      element.style.setProperty(name, value);
    }
  }

  const onWheel = (event: WheelEvent) =>
    wheelCamera(event, viewport.value, camera);

  function startPan(event: PointerEvent): boolean {
    const isPan =
      event.button === MIDDLE_BUTTON ||
      (event.button === 0 && isSpaceHeld.value);
    if (!isPan) return false;
    event.preventDefault();
    viewport.value?.setPointerCapture?.(event.pointerId);
    panning.value = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
    };
    return true;
  }

  function onPointerMove(event: PointerEvent): void {
    const from = panning.value;
    if (!from || from.pointerId !== event.pointerId) return;
    camera.panBy(event.clientX - from.x, event.clientY - from.y);
    panning.value = { ...from, x: event.clientX, y: event.clientY };
  }

  function stopPanning(event: PointerEvent): void {
    if (panning.value?.pointerId === event.pointerId) panning.value = undefined;
  }

  function onKeydown(event: KeyboardEvent): void {
    const direction = PAN_DIRECTIONS.get(event.key);
    if (!direction || isFieldKey(event.target) || event.altKey) return;
    event.preventDefault();
    const distance = event.shiftKey ? ARROW_PAN_FAST_PX : ARROW_PAN_PX;
    camera.panBy(direction[0] * distance, direction[1] * distance);
  }

  function onSpace(event: KeyboardEvent): void {
    if (event.code !== "Space") return;
    if (event.type === "keyup") {
      if (!isSpaceHeld.value) return;
      event.preventDefault();
      isSpaceHeld.value = false;
      return;
    }
    if (!options.isOpen.value || !pansOnSpace(event.target, viewport.value))
      return;
    event.preventDefault();
    isSpaceHeld.value = true;
  }

  function releaseSpace(): void {
    isSpaceHeld.value = false;
    panning.value = undefined;
  }

  watch(viewport, (element) => camera.attach(element), { immediate: true });
  const takeFocus = () => {
    if (options.takesFocus === false) return;
    viewport.value?.focus({ preventScroll: true });
  };
  watch(options.isOpen, async (isOpen) => {
    if (!isOpen) {
      releaseSpace();
      return;
    }
    await nextTick();
    takeFocus();
  });
  watch([() => camera.camera.value, viewport, world], drawCamera, {
    flush: "post",
    immediate: true,
  });

  onMounted(() => {
    viewport.value?.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onSpace);
    window.addEventListener("keyup", onSpace);
    window.addEventListener("blur", releaseSpace);
    takeFocus();
  });

  onBeforeUnmount(() => {
    viewport.value?.removeEventListener("wheel", onWheel);
    window.removeEventListener("keydown", onSpace);
    window.removeEventListener("keyup", onSpace);
    window.removeEventListener("blur", releaseSpace);
    camera.attach(null);
  });

  return {
    isSpaceHeld,
    panning,
    startPan,
    onPointerMove,
    stopPanning,
    onKeydown,
  };
}
