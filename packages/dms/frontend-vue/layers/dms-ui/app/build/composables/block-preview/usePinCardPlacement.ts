import { shallowRef, watch } from "vue";
import { useRafFn } from "@vueuse/core";
import type { PreviewRect } from "../../utils/blockPreviewMessages";
import type { FramePoint } from "../../utils/mockupPins";
import { CANVAS_COVER_ATTRIBUTE } from "../../utils/canvasRoom";

/** Where a card opens from its pin's spot: right of the pin, a little above it. */
const CARD_REM = { x: 2.25, y: -2 };
const PIN_SIZE = 28;
const GAP = 8;

/** Everything that floats over a canvas and would hide part of a card. */
const OVER_CANVAS = [
  CANVAS_COVER_ATTRIBUTE,
  "data-dms-canvas-overlay",
  "data-dms-floating-panel",
]
  .map((attribute) => `[${attribute}]`)
  .join();

interface Size {
  width: number;
  height: number;
}

function overlaps(a: PreviewRect, b: PreviewRect): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

const clamp = (value: number, max: number) =>
  Math.max(GAP, Math.min(value, max - GAP));

/**
 * The top left corner of a card of `size` whole inside `room` and clear of
 * `covers`: `preferred` when it is, else such a place that leaves the pin on
 * `pin` in sight, as close to the pin as it can, then to `preferred`. All in
 * the canvas's pixels.
 */
function placeCard(
  pin: FramePoint,
  preferred: FramePoint,
  size: Size,
  room: Size,
  covers: readonly PreviewRect[],
): FramePoint {
  const last = {
    x: room.width - size.width,
    y: room.height - size.height,
  };
  const pinBox = {
    x: pin.x,
    y: pin.y - PIN_SIZE,
    width: PIN_SIZE,
    height: PIN_SIZE,
  };
  const isWhole = ({ x, y }: FramePoint) =>
    x >= 0 &&
    y >= 0 &&
    x <= last.x &&
    y <= last.y &&
    !covers.some((cover) => overlaps({ x, y, ...size }, cover));
  if (isWhole(preferred)) return preferred;

  const columns = [
    clamp(preferred.x, last.x),
    pin.x - GAP - size.width,
    ...covers.flatMap((cover) => [
      cover.x - GAP - size.width,
      cover.x + cover.width + GAP,
    ]),
  ];
  const rows = [
    clamp(preferred.y, last.y),
    ...covers.flatMap((cover) => [
      cover.y - GAP - size.height,
      cover.y + cover.height + GAP,
    ]),
  ];
  const rank = (at: FramePoint) => [
    overlaps({ ...at, ...size }, pinBox) ? 1 : 0,
    Math.hypot(
      Math.max(0, pinBox.x - at.x - size.width, at.x - pinBox.x - PIN_SIZE),
      Math.max(0, pinBox.y - at.y - size.height, at.y - pinBox.y - PIN_SIZE),
    ),
    Math.hypot(at.x - preferred.x, at.y - preferred.y),
  ];
  const [best] = columns
    .flatMap((x) => rows.map((y) => ({ x, y })))
    .filter(isWhole)
    .map((at) => ({ at, rank: rank(at) }))
    .sort(
      (a, b) =>
        a.rank
          .map((value, index) => value - (b.rank[index] ?? 0))
          .find((difference) => difference !== 0) ?? 0,
    );
  return (
    best?.at ?? { x: clamp(preferred.x, last.x), y: clamp(preferred.y, last.y) }
  );
}

/**
 * How far from its pin's spot, in screen pixels, the card must open to stay
 * in sight on a canvas; undefined where it opens as usual: outside a canvas,
 * or once the camera left the pin's spot out of it.
 */
function measure(
  layer: HTMLElement,
  card: HTMLElement,
  point: FramePoint,
): FramePoint | undefined {
  const canvas = layer.closest("[data-dms-canvas-viewport]");
  const view = canvas?.getBoundingClientRect();
  if (!view || !layer.offsetWidth) return undefined;
  const drawn = layer.getBoundingClientRect();
  const scale = drawn.width / layer.offsetWidth;
  const pin = {
    x: drawn.left - view.left + point.x * scale,
    y: drawn.top - view.top + point.y * scale,
  };
  if (pin.x < 0 || pin.y < 0 || pin.x > view.width || pin.y > view.height) {
    return undefined;
  }
  const rem =
    Number.parseFloat(getComputedStyle(document.documentElement).fontSize) ||
    16;
  const preferred = {
    x: pin.x + CARD_REM.x * rem,
    y: pin.y + CARD_REM.y * rem,
  };
  const covers = [...document.querySelectorAll(OVER_CANVAS)]
    .map((element) => element.getBoundingClientRect())
    .filter((rect) => rect.width > 0 && rect.height > 0)
    .map((rect) => ({
      x: rect.left - view.left,
      y: rect.top - view.top,
      width: rect.width,
      height: rect.height,
    }));
  const size = { width: card.offsetWidth, height: card.offsetHeight };
  const place = placeCard(pin, preferred, size, view, covers);
  if (place === preferred) return undefined;
  return { x: place.x - pin.x, y: place.y - pin.y };
}

/**
 * The `transform` of an open card drawn on `point` of `layer` at the size
 * `unscaled` gives back. While a card is open it is measured on every frame,
 * since the camera moves the canvas without rendering anything again; a
 * layer with no card runs nothing.
 */
export function usePinCardPlacement(
  layer: () => HTMLElement | null,
  card: () => HTMLElement | undefined,
  point: () => FramePoint | undefined,
) {
  const offset = shallowRef<FramePoint>();
  const frames = useRafFn(
    () => {
      const on = layer();
      const drawn = card();
      const at = point();
      const next = on && drawn && at ? measure(on, drawn, at) : undefined;
      if (next?.x === offset.value?.x && next?.y === offset.value?.y) return;
      offset.value = next;
    },
    { immediate: false },
  );
  watch(
    () => point() !== undefined,
    (isOpen) => {
      if (isOpen) return frames.resume();
      frames.pause();
      offset.value = undefined;
    },
    { immediate: true },
  );
  return (unscaled: string) => {
    const at = offset.value;
    const move = at
      ? `${at.x}px, ${at.y}px`
      : `${CARD_REM.x}rem, ${CARD_REM.y}rem`;
    return `scale(${unscaled}) translate(${move})`;
  };
}
