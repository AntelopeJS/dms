import { HTTPResult } from "@antelopejs/interface-api";
import type {
  BlockSaveConflict,
  BlockSaveRefusal,
} from "@antelopejs/interface-dms/base/block-save";
import type { CalendarEvent } from "@antelopejs/interface-dms/base/calendar";

const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const JSON_TYPE = "application/json";

/** Why the route does not write a change, and the form field it is about. */
export interface CalendarRefusal {
  message: string;
  field?: string;
  retryable?: boolean;
}

/** A refusal the user must fix before saving again. */
export function final(message: string, field: string): CalendarRefusal {
  return { message, field, retryable: false };
}

/** A 400 naming what the request got wrong, in the `text` the DMS shows as it is. */
export function badRequest(text: string): HTTPResult {
  return new HTTPResult(HTTP_BAD_REQUEST, JSON.stringify({ text }), JSON_TYPE);
}

/** A 404 naming what an action asked for and the route no longer holds, in the `text` the DMS shows as it is. */
export function missing(text: string): HTTPResult {
  return new HTTPResult(HTTP_NOT_FOUND, JSON.stringify({ text }), JSON_TYPE);
}

/** The `id` an event action names in its URL (`?id={{row.id}}`). */
export function actionId(params: URLSearchParams): string {
  const id = params.get("id");
  if (!id) throw badRequest("Expected ?id=<event id>.");
  return id;
}

/** A change the route refuses, with the reason the block shows. */
export function refused(
  index: number,
  refusal: CalendarRefusal,
): BlockSaveRefusal {
  return { ...refusal, index, code: "refused" };
}

/** A change made on an event gone since the user read it. */
export function notFound(index: number, message: string): BlockSaveRefusal {
  return { index, message, code: "notFound" };
}

/** A change made on an event that moved since the user read it. */
export function conflict(
  index: number,
  message: string,
  current: CalendarEvent,
): BlockSaveConflict<CalendarEvent> {
  return { index, message, current };
}
