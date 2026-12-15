import { isBoolean, isNumber } from "../../../../dms-core/app/utils/type-check";
import { isRecord, PREVIEW_CHANNEL } from "./blockPreviewChannel";

/**
 * Parent → iframe: while enabled, hovering a block outlines it and a click
 * selects it instead of reaching it.
 */
export interface PreviewInspectMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "inspect";
  enabled: boolean;
}

/**
 * Parent → iframe: whether the page header is the selection, which the frame
 * keeps outlined while it is.
 */
export interface PreviewHeaderSelectedMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "header-selected";
  selected: boolean;
}

/**
 * Parent → iframe: the frame is at least this tall, in CSS pixels, so a short
 * page fills the window it is drawn in: the sidebar and the background reach
 * the bottom. A longer page grows past it; 0 lifts the floor.
 */
export interface PreviewMinHeightMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "min-height";
  height: number;
}

export function isInspectMessage(
  value: Parameters<typeof isRecord>[0],
): value is PreviewInspectMessage {
  return (
    isRecord(value) &&
    value.channel === PREVIEW_CHANNEL &&
    value.type === "inspect" &&
    isBoolean(value.enabled)
  );
}

export function isHeaderSelectedMessage(
  value: Parameters<typeof isRecord>[0],
): value is PreviewHeaderSelectedMessage {
  return (
    isRecord(value) &&
    value.channel === PREVIEW_CHANNEL &&
    value.type === "header-selected" &&
    isBoolean(value.selected)
  );
}

export function isMinHeightMessage(
  value: Parameters<typeof isRecord>[0],
): value is PreviewMinHeightMessage {
  return (
    isRecord(value) &&
    value.channel === PREVIEW_CHANNEL &&
    value.type === "min-height" &&
    isNumber(value.height) &&
    Number.isFinite(value.height) &&
    value.height >= 0
  );
}

export function previewInspectMessage(enabled: boolean): PreviewInspectMessage {
  return { channel: PREVIEW_CHANNEL, type: "inspect", enabled };
}

export function previewHeaderSelectedMessage(
  selected: boolean,
): PreviewHeaderSelectedMessage {
  return { channel: PREVIEW_CHANNEL, type: "header-selected", selected };
}

export function previewMinHeightMessage(
  height: number,
): PreviewMinHeightMessage {
  return { channel: PREVIEW_CHANNEL, type: "min-height", height };
}
