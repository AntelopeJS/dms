import type { JsonValue } from "../../../../dms-core/app/types/json";
import {
  isBoolean,
  isNumber,
  isString,
} from "../../../../dms-core/app/utils/type-check";
import { isRecord, PREVIEW_CHANNEL } from "./blockPreviewChannel";

/**
 * Parent → iframe: draw the preview's frame to an image and answer with a
 * `capture` of the same `id`. The frame is captured as it is, so a parent
 * asks once the page it sent is drawn.
 */
export interface PreviewCaptureRequestMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "capture";
  /** Pairs the answer with the request. */
  id: number;
}

/** Iframe → parent: the image of the frame a `capture` asked for. A Blob is structured-cloned into the parent's realm, so `instanceof Blob` holds there. */
export interface PreviewCaptureMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "capture";
  /** The `id` of the request this answers. */
  id: number;
  image: Blob;
}

/** Iframe → parent: the frame could not be captured. */
export interface PreviewCaptureFailedMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "capture";
  /** The `id` of the request this answers. */
  id: number;
  error: string;
}

/** Iframe → parent: the answer to a `capture` request, the image or why there is none. */
export type PreviewCaptureAnswer =
  PreviewCaptureMessage | PreviewCaptureFailedMessage;

/**
 * Parent → iframe: while `held`, a capture under way waits before its next
 * step, since the iframe shares the parent's main thread. The Overview holds
 * its frames while its camera moves, so the canvas keeps drawing as it pans.
 */
export interface PreviewHoldMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "hold";
  held: boolean;
}

export function previewHoldMessage(held: boolean): PreviewHoldMessage {
  return { channel: PREVIEW_CHANNEL, type: "hold", held };
}

export function isHoldMessage(
  value: Parameters<typeof isRecord>[0],
): value is PreviewHoldMessage {
  return (
    isRecord(value) &&
    value.channel === PREVIEW_CHANNEL &&
    value.type === "hold" &&
    isBoolean(value.held)
  );
}

export function previewCaptureRequestMessage(
  id: number,
): PreviewCaptureRequestMessage {
  return { channel: PREVIEW_CHANNEL, type: "capture", id };
}

export function previewCaptureMessage(
  id: number,
  image: Blob,
): PreviewCaptureMessage {
  return { channel: PREVIEW_CHANNEL, type: "capture", id, image };
}

export function previewCaptureFailedMessage(
  id: number,
  error: string,
): PreviewCaptureFailedMessage {
  return { channel: PREVIEW_CHANNEL, type: "capture", id, error };
}

function isRequestId(value: JsonValue | undefined): value is number {
  return isNumber(value) && Number.isInteger(value);
}

/** Whether `value` is a `capture` request: an integer id, nothing else asked. */
export function isCaptureRequestMessage(
  value: Parameters<typeof isRecord>[0],
): value is PreviewCaptureRequestMessage {
  return (
    isRecord(value) &&
    value.channel === PREVIEW_CHANNEL &&
    value.type === "capture" &&
    isNumber(value.id) &&
    Number.isInteger(value.id)
  );
}

/**
 * The answer to a `capture` in the fields the preview posted: an image Blob,
 * or why there is none; undefined when it holds neither. The image is checked
 * for what it is, a Blob of an image type, since a string or a JSON object in
 * its place would be handed to an `<img>` as a source.
 */
export function parseCaptureAnswer({
  id,
  image,
  error,
}: {
  id?: JsonValue;
  image?: JsonValue | Blob;
  error?: JsonValue;
}): PreviewCaptureAnswer | undefined {
  if (!isRequestId(id)) return undefined;
  if (image instanceof Blob && image.type.startsWith("image/")) {
    return previewCaptureMessage(id, image);
  }
  return isString(error) ? previewCaptureFailedMessage(id, error) : undefined;
}
