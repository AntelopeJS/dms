import type { JsonValue } from "../../../../dms-core/app/types/json";
import { isNumber } from "../../../../dms-core/app/utils/type-check";
import { PREVIEW_CHANNEL } from "./blockPreviewChannel";

/**
 * Iframe → parent: the pointer was pressed in the preview, with this button.
 * The parent's own document never sees a press in the iframe, and inspecting
 * keeps the press from moving the focus there.
 */
export interface PreviewPressMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "press";
  button: number;
}

/**
 * Iframe → parent: Ctrl or ⌘ and the wheel, or a pinch, turned over the page,
 * which the parent's own document never sees. The preview keeps the browser
 * from zooming the page itself. The wheel's deltas are as the event gave
 * them, `deltaMode` included; `x` and `y` are the pointer's, in the frame's
 * document.
 */
export interface PreviewZoomMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "zoom";
  deltaX: number;
  deltaY: number;
  /** `WheelEvent.deltaMode`: 0 pixels, 1 lines, 2 pages. */
  deltaMode: number;
  x: number;
  y: number;
}

/** Iframe → parent: a click met a built block the page frame draws read-only; the parent says so outside the frame, where the user looks. */
export interface PreviewFrozenMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "frozen";
}

/** Iframe → parent, while inspecting: the page header was clicked, which selects it. */
export interface PreviewSelectHeaderMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "select-header";
}

export function previewFrozenMessage(): PreviewFrozenMessage {
  return { channel: PREVIEW_CHANNEL, type: "frozen" };
}

export function previewSelectHeaderMessage(): PreviewSelectHeaderMessage {
  return { channel: PREVIEW_CHANNEL, type: "select-header" };
}

export function previewPressMessage(button: number): PreviewPressMessage {
  return { channel: PREVIEW_CHANNEL, type: "press", button };
}

export function previewZoomMessage(
  zoom: Omit<PreviewZoomMessage, "channel" | "type">,
): PreviewZoomMessage {
  return { channel: PREVIEW_CHANNEL, type: "zoom", ...zoom };
}

function isFiniteNumber(value: JsonValue | undefined): value is number {
  return isNumber(value) && Number.isFinite(value);
}

/** The `WheelEvent.deltaMode` values: pixels, lines, pages. */
const WHEEL_DELTA_MODES: readonly number[] = [0, 1, 2];

/** The press a posted `button` makes, or undefined unless it is an integer. */
export function parsePressMessage(
  button: JsonValue | undefined,
): PreviewPressMessage | undefined {
  return isNumber(button) && Number.isInteger(button)
    ? previewPressMessage(button)
    : undefined;
}

/** The zoom a posted wheel makes, or undefined unless every field is a finite number and `deltaMode` is a wheel mode. */
export function parseZoomMessage({
  deltaX,
  deltaY,
  deltaMode,
  x,
  y,
}: {
  deltaX?: JsonValue;
  deltaY?: JsonValue;
  deltaMode?: JsonValue;
  x?: JsonValue;
  y?: JsonValue;
}): PreviewZoomMessage | undefined {
  return isFiniteNumber(deltaX) &&
    isFiniteNumber(deltaY) &&
    isFiniteNumber(deltaMode) &&
    WHEEL_DELTA_MODES.includes(deltaMode) &&
    isFiniteNumber(x) &&
    isFiniteNumber(y)
    ? previewZoomMessage({ deltaX, deltaY, deltaMode, x, y })
    : undefined;
}
