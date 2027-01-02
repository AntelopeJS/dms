import { onBeforeUnmount, type Ref } from "vue";
import type { CanvasView } from "../../../components/flow-canvas/canvasCamera";
import { isReducedMotionActive } from "../../../utils/reducedMotion";

const EASE_MS = 220;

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

/**
 * A canvas's camera and the two ways it moves: a jump, as the pointer moves
 * it, and an ease of {@link EASE_MS}, as the controls and the keyboard move
 * it, which jumps when the reader asks for less motion. The Studio's
 * canvases and the customer file's share it.
 */
export function useEasedCamera(camera: Ref<CanvasView>) {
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
