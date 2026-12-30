import { isRecord, PREVIEW_CHANNEL } from "./blockPreviewChannel";

/**
 * Parent → iframe: the parent listens now. A mounted preview says `ready`
 * again, because a parent can start listening after the preview said it:
 * the frame of a page rendered on the server loads before the page hydrates.
 */
export interface PreviewHelloMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "hello";
}

/**
 * Parent → iframe: the pointer was pressed in the parent's document, outside
 * the frame, which the frame's own document never sees. The frame closes the
 * menus and popovers it holds open, as a press of its own outside them would.
 */
export interface PreviewDismissMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "dismiss";
}

/**
 * Parent → iframe, while inspecting: report where each block sits now, even
 * when nothing moved, so the parent can wait for the layout after a change of
 * its own that may resize the frame.
 */
export interface PreviewMeasureMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "measure";
}

function isSignalMessage(
  value: Parameters<typeof isRecord>[0],
  type: "hello" | "dismiss" | "measure",
): boolean {
  return (
    isRecord(value) && value.channel === PREVIEW_CHANNEL && value.type === type
  );
}

export function isHelloMessage(
  value: Parameters<typeof isRecord>[0],
): value is PreviewHelloMessage {
  return isSignalMessage(value, "hello");
}

export function isDismissMessage(
  value: Parameters<typeof isRecord>[0],
): value is PreviewDismissMessage {
  return isSignalMessage(value, "dismiss");
}

export function isMeasureMessage(
  value: Parameters<typeof isRecord>[0],
): value is PreviewMeasureMessage {
  return isSignalMessage(value, "measure");
}

export function previewMeasureMessage(): PreviewMeasureMessage {
  return { channel: PREVIEW_CHANNEL, type: "measure" };
}

export function previewHelloMessage(): PreviewHelloMessage {
  return { channel: PREVIEW_CHANNEL, type: "hello" };
}

export function previewDismissMessage(): PreviewDismissMessage {
  return { channel: PREVIEW_CHANNEL, type: "dismiss" };
}
