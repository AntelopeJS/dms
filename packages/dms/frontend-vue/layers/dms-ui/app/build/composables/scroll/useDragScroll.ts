import { useEventListener, useResizeObserver } from "@vueuse/core";
import { computed, type MaybeRefOrGetter, ref, toValue, watch } from "vue";
import { isReducedMotionActive } from "../../../utils/reducedMotion";

/** Pixels a press travels before it is a drag: under it, it is a click. */
const DRAG_THRESHOLD = 4;

/** Width of the fade on an edge that hides items, and the room `reveal` keeps clear of it. */
const FADE_EDGE = 24;

/** Pixels a wheel line is worth, for a wheel that counts in lines. */
const WHEEL_LINE = 16;

type Strip = MaybeRefOrGetter<HTMLElement | null | undefined>;

interface Press {
  pointerId: number;
  x: number;
  scrollLeft: number;
  dragging: boolean;
}

export interface DragScroll {
  /**
   * Scrolls the strip so the element shows whole and clear of the fades.
   * Smooth unless motion is reduced or `instant` is set.
   */
  reveal(element: HTMLElement, options?: { instant?: boolean }): void;
}

const isRtl = (strip: HTMLElement): boolean =>
  getComputedStyle(strip).direction === "rtl";

const overflowOf = (strip: HTMLElement): number =>
  strip.scrollWidth - strip.clientWidth;

/** How far the strip is scrolled from its start, in either direction. */
const offsetOf = (strip: HTMLElement): number => Math.abs(strip.scrollLeft);

function wheelPixels(event: WheelEvent, strip: HTMLElement): number {
  if (event.deltaMode === WheelEvent.DOM_DELTA_LINE)
    return event.deltaY * WHEEL_LINE;
  if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE)
    return event.deltaY * strip.clientWidth;
  return event.deltaY;
}

/**
 * The mask that fades each edge of the strip hiding items, or `""` when none
 * does. The stops are in pixels of the strip's width.
 */
function edgeMask(strip: HTMLElement): string {
  const offset = offsetOf(strip);
  const start = offset > 1;
  const end = offset < overflowOf(strip) - 1;
  if (!start && !end) return "";
  const side = (hidden: boolean) => (hidden ? "transparent" : "var(--ui-bg)");
  const direction = isRtl(strip) ? "left" : "right";
  const fadeEnd = strip.clientWidth - FADE_EDGE;
  return `linear-gradient(to ${direction}, ${side(start)}, var(--ui-bg) ${FADE_EDGE}px, var(--ui-bg) ${fadeEnd}px, ${side(end)})`;
}

function useEdgeFades(target: Strip): void {
  const mask = ref("");
  const sync = () => {
    const strip = toValue(target);
    if (strip) mask.value = edgeMask(strip);
  };

  watch(
    [() => toValue(target), mask],
    ([strip, value], [previous]) => {
      if (previous && previous !== strip) previous.style.maskImage = "";
      if (strip) strip.style.maskImage = value;
    },
    { flush: "post" },
  );
  watch(() => toValue(target), sync, { immediate: true, flush: "post" });

  const observed = computed(() => {
    const strip = toValue(target);
    if (!strip) return [];
    const items = [...strip.children].filter(
      (child): child is HTMLElement => child instanceof HTMLElement,
    );
    return [strip, ...items];
  });
  useResizeObserver(observed, sync);
  useEventListener(target, "scroll", sync, { passive: true });
}

/**
 * A mouse or pen press that travels drags the strip, and its click is
 * swallowed. While the strip overflows, the press is held from its default
 * (focus, text selection, an item that acts on press), and the click that
 * ends a press that did not travel focuses the clicked item instead.
 */
function usePressDrag(target: Strip): void {
  let press: Press | undefined;
  let swallowClick = false;

  useEventListener(target, "pointerdown", (event: PointerEvent) => {
    const strip = toValue(target);
    press = undefined;
    if (!strip || event.pointerType === "touch" || event.button !== 0) return;
    if (overflowOf(strip) <= 1) return;
    press = {
      pointerId: event.pointerId,
      x: event.clientX,
      scrollLeft: strip.scrollLeft,
      dragging: false,
    };
  });

  useEventListener(
    target,
    "mousedown",
    (event: MouseEvent) => {
      if (press) event.preventDefault();
    },
    { capture: true },
  );

  useEventListener(target, "pointermove", (event: PointerEvent) => {
    const strip = toValue(target);
    if (!strip || press?.pointerId !== event.pointerId) return;
    if (event.buttons === 0) return endPress(event);
    const travel = event.clientX - press.x;
    if (!press.dragging) {
      if (Math.abs(travel) < DRAG_THRESHOLD) return;
      press.dragging = true;
      strip.setPointerCapture(event.pointerId);
      strip.style.cursor = "grabbing";
    }
    strip.scrollLeft = press.scrollLeft - travel;
  });

  function endPress(event: PointerEvent): void {
    const strip = toValue(target);
    if (press?.pointerId !== event.pointerId) return;
    if (press.dragging && strip) {
      strip.style.cursor = "";
      swallowClick = true;
      setTimeout(() => {
        swallowClick = false;
      });
    }
    press = undefined;
  }
  useEventListener(target, "pointerup", endPress);
  useEventListener(target, "pointercancel", endPress);

  useEventListener(
    target,
    "click",
    (event: MouseEvent) => {
      const strip = toValue(target);
      if (swallowClick) {
        swallowClick = false;
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (!strip || event.ctrlKey || !(event.target instanceof Element)) return;
      const item = event.target.closest<HTMLElement>("button, a[href]");
      if (item && strip.contains(item) && item !== document.activeElement)
        item.focus({ preventScroll: true });
    },
    { capture: true },
  );

  useEventListener(target, "dragstart", (event: DragEvent) => {
    if (press) event.preventDefault();
  });
}

/** A vertical wheel scrolls the strip sideways while it has room to go. */
function useSidewaysWheel(target: Strip): void {
  useEventListener(
    target,
    "wheel",
    (event: WheelEvent) => {
      const strip = toValue(target);
      if (!strip || event.ctrlKey) return;
      if (Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      const pixels = wheelPixels(event, strip);
      const offset = offsetOf(strip);
      const room = pixels > 0 ? overflowOf(strip) - offset : offset;
      if (room <= 1) return;
      event.preventDefault();
      strip.scrollBy({
        left: isRtl(strip) ? -pixels : pixels,
        behavior: isReducedMotionActive() ? "instant" : "smooth",
      });
    },
    { passive: false },
  );
}

/**
 * A horizontal strip whose items can run past its width, scrolled without a
 * scrollbar. The strip keeps `overflow-x: auto` and hides its scrollbar.
 *
 * - A mouse or a pen presses and drags the strip sideways. The press does not
 *   act (no focus, no selection, no press activation): the click that ends a
 *   press which did not travel focuses the clicked item, and a drag swallows
 *   its click. Touch and trackpads keep their native scroll.
 * - A vertical wheel over the strip scrolls it sideways while it has room to
 *   go, and the page's scroll otherwise.
 * - An edge that hides items fades out (a CSS mask, nothing in the
 *   accessibility tree).
 *
 * Only while the strip overflows: a strip that fits behaves as it did.
 *
 * @internal
 */
export function useDragScroll(target: Strip): DragScroll {
  useEdgeFades(target);
  usePressDrag(target);
  useSidewaysWheel(target);

  function reveal(element: HTMLElement, options?: { instant?: boolean }) {
    const strip = toValue(target);
    if (!strip || overflowOf(strip) <= 1) return;
    const box = strip.getBoundingClientRect();
    const item = element.getBoundingClientRect();
    const before = item.left - (box.left + FADE_EDGE);
    const after = item.right - (box.right - FADE_EDGE);
    const left = before < 0 ? before : Math.max(after, 0);
    if (Math.abs(left) < 1) return;
    strip.scrollBy({
      left,
      behavior:
        options?.instant || isReducedMotionActive() ? "instant" : "smooth",
    });
  }

  return { reveal };
}
