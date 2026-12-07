import { HTTPResult } from "@antelopejs/interface-api";
import type {
  BlockSaveConflict,
  BlockSaveRefusal,
} from "@antelopejs/interface-dms/base/block-save";
import {
  AGENDA_CHANGE_KINDS,
  type AgendaChange,
  type AgendaSaveRequest,
} from "@antelopejs/interface-dms/base/full-agenda-save";
import type { AgendaEvent } from "@antelopejs/interface-dms/base/full-agenda-types";
import { z } from "zod";

const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const JSON_TYPE = "application/json";

const CHANGE_KINDS = new Set<string>(AGENDA_CHANGE_KINDS);
const SCOPES = new Set<string>(["occurrence", "series"]);
const CHANGE_ID = z.string();
const OCCURRENCE_SEPARATOR = "@";
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** A save request checked for its shape. */
export interface AgendaSaveInput {
  changes: AgendaChange[];
  /**
   * Whether each change's `revision` is compared with the stored one: the
   * block's `conflicts: "detect"`, unless the user chose Overwrite.
   */
  detectsConflicts: boolean;
}

/** Why the route does not write a change, and the form field it is about. */
export interface AgendaRefusal {
  message: string;
  field?: string;
  retryable?: boolean;
}

/** A 400 naming what the request got wrong, as the playground's routes answer. */
export function badRequest(message: string): HTTPResult {
  return new HTTPResult(
    HTTP_BAD_REQUEST,
    JSON.stringify({ message }),
    JSON_TYPE,
  );
}

/** A 404 naming what an action asked for and the route no longer holds. */
export function missing(message: string): HTTPResult {
  return new HTTPResult(HTTP_NOT_FOUND, JSON.stringify({ message }), JSON_TYPE);
}

/** The `id` an event action names in its URL (`?id={{row.id}}`). */
export function actionId(params: URLSearchParams): string {
  const id = params.get("id");
  if (!id) throw badRequest("Expected ?id=<event id>.");
  return id;
}

/** Whether a text is a day that exists (`2026-02-28`, not `2026-02-30`). */
function isCalendarDay(text: string): boolean {
  if (!DAY_PATTERN.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

/**
 * A change named by an occurrence's id (`<series id>@<day>`) as one naming
 * its series and that day.
 */
function normalized(change: AgendaChange): AgendaChange {
  const [id, day] = change.id?.split(OCCURRENCE_SEPARATOR) ?? [];
  if (!day) return change;
  return { ...change, id, occurrence: change.occurrence ?? day };
}

function isChange(change: AgendaChange | null | undefined): boolean {
  if (!change || !CHANGE_KINDS.has(change.kind)) return false;
  if (change.kind !== "create" && !CHANGE_ID.safeParse(change.id).success)
    return false;
  if (change.occurrence !== undefined && !isCalendarDay(change.occurrence)) {
    return false;
  }
  return change.scope === undefined || SCOPES.has(change.scope);
}

/**
 * The changes a `saveUrl` received, checked for their shape: a body that is
 * not an {@link AgendaSaveRequest} fails the whole request with a 400.
 */
export function readAgendaSave(
  body: AgendaSaveRequest | undefined,
): AgendaSaveInput {
  const sent = body?.changes;
  const changes = Array.isArray(sent)
    ? sent.map((change) => (change ? normalized(change) : change))
    : undefined;
  if (!changes || !changes.every(isChange)) {
    throw badRequest(
      "Expected { changes: [{ kind, id?, tempId?, patch?, occurrence?: YYYY-MM-DD, scope?: occurrence | series, revision? }] }.",
    );
  }
  return {
    changes,
    detectsConflicts: body?.conflicts === "detect" && body.overwrite !== true,
  };
}

/** A change the route refuses, with the reason the block shows. */
export function refused(
  index: number,
  refusal: AgendaRefusal,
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
  current: AgendaEvent,
): BlockSaveConflict<AgendaEvent> {
  return { index, message, current };
}
