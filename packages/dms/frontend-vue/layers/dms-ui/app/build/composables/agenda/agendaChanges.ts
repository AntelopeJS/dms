import type { AgendaEvent } from "../../../types/full-agenda.generated";
import type {
  AgendaChange,
  AgendaEventPatch,
} from "../../../types/full-agenda-save.generated";
import type { SaveEdit } from "../block-save/saveTypes";
import type { AgendaEdit, AgendaOccurrenceState } from "./agendaModel";
import { occurrenceKey } from "./agendaRecurrence";
import { mergePatch, patchEvent } from "./agendaPatch";
import {
  copyField,
  dataValue,
  PATCH_FIELDS,
  type AgendaPatchValue,
} from "./agendaPatchFields";
import { isSeriesPair, patchSeries, rebaseSeriesChange } from "./agendaSeries";

export { mergePatch, patchEvent, withoutAbsent } from "./agendaPatch";
export {
  seriesTimeZone,
  zonedShift,
  type AgendaZonedShift,
} from "./agendaSeries";

/** How an occurrence shows its change. */
export interface AgendaEditMark {
  state: AgendaOccurrenceState;
  /** The occurrence day the change is of, for a change of a whole series. */
  occurrence?: string;
}

const PATCH_KEYS: Array<keyof AgendaEventPatch> = [
  "title",
  "start",
  "end",
  "allDay",
  "calendarId",
  "location",
  "description",
  "data",
];

/** What a change is written under: the new event's `tempId`, `<id>@<day>` for one occurrence alone, else the event id. */
export function agendaEditKey(change: AgendaChange): string {
  if (change.tempId && change.kind === "create") return change.tempId;
  if (change.scope === "occurrence" && change.occurrence && change.id)
    return occurrenceKey(change.id, change.occurrence);
  return change.id ?? change.tempId ?? "";
}

const isCreate = (change: AgendaChange) => change.kind === "create";
const isRemoval = (change: AgendaChange) => change.kind === "delete";

function sameValue(a: AgendaPatchValue, b: AgendaPatchValue): boolean {
  if (a === b) return true;
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/**
 * The fields `patch` sets, as `event` holds them: a change's `previous`. A
 * field the event does not hold is `null` (an Undo clears it again), and so
 * is a `data` key it does not hold; an absent `allDay` reads `false`.
 */
export function previousOf(
  event: AgendaEvent,
  patch: AgendaEventPatch | undefined,
): AgendaEventPatch {
  const previous: AgendaEventPatch = {};
  if (!patch) return previous;
  for (const key of PATCH_FIELDS)
    if (Object.hasOwn(patch, key)) copyField(previous, event, key);
  if (Object.hasOwn(patch, "allDay")) previous.allDay ??= false;
  if (patch.data) {
    const data = event.data ?? {};
    previous.data = Object.fromEntries(
      Object.keys(patch.data).map((field) => [
        field,
        dataValue(data, field) ?? null,
      ]),
    );
  }
  return previous;
}

/** Every field a change can set, as `event` holds them (what a delete's Undo re-creates). */
export function eventFields(event: AgendaEvent): AgendaEventPatch {
  const fields: AgendaEventPatch = {};
  for (const key of PATCH_FIELDS)
    if (event[key] !== undefined) copyField(fields, event, key);
  if (event.data !== undefined) fields.data = event.data;
  return fields;
}

/** Whether a change puts every field back as it was. */
function isNoop(change: AgendaChange): boolean {
  const patch = change.patch ?? {};
  const previous = change.previous ?? {};
  return PATCH_KEYS.every((key) => {
    if (!(key in patch)) return true;
    if (key !== "data") return sameValue(patch[key], previous[key]);
    const data = patch.data ?? {};
    return Object.keys(data).every((field) =>
      sameValue(data[field], previous.data?.[field]),
    );
  });
}

/** The kind two changes of one event make as one: an `update` wins, two of one kind keep it, else a `move`. */
export function mergedKind(
  existing: AgendaChange,
  next: AgendaChange,
): AgendaChange["kind"] {
  if (existing.kind === "update" || next.kind === "update") return "update";
  return existing.kind === next.kind ? next.kind : "move";
}

/**
 * Two changes of one event as one: a new event stays a `create` with the
 * fields of both, and a delete of it cancels both; a
 * delete keeps the fields as they were first; two edits keep the first
 * `previous`. `null` when they cancel out, or put the event back as it was.
 * `timeZone` is the series' zone, for two series changes made through
 * different occurrences.
 */
export function mergeChanges(
  existing: AgendaChange,
  next: AgendaChange,
  timeZone = "UTC",
): AgendaChange | null {
  if (isRemoval(next)) {
    if (isCreate(existing)) return null;
    return { ...next, previous: mergePatch(next.previous, existing.previous) };
  }
  if (isCreate(existing))
    return { ...existing, patch: mergePatch(existing.patch, next.patch) };
  if (isRemoval(existing)) return next;
  if (isSeriesPair(existing, next))
    return {
      ...rebaseSeriesChange(existing, next, timeZone),
      kind: mergedKind(existing, next),
    };
  const merged: AgendaChange = {
    ...existing,
    kind: mergedKind(existing, next),
    patch: mergePatch(existing.patch, next.patch),
    previous: mergePatch(next.previous, existing.previous),
  };
  return isNoop(merged) ? null : merged;
}

/** The event a `create` draws before the route answers it. */
export function eventOfCreate(change: AgendaChange): AgendaEvent {
  return patchEvent(
    { title: "", start: "", id: change.tempId ?? change.id ?? "" },
    change.patch,
  );
}

/** A series with one more day left out. */
function withException(event: AgendaEvent, day: string): AgendaEvent {
  if (!event.recurrence) return event;
  const exceptions = event.recurrence.exceptions ?? [];
  if (exceptions.includes(day)) return event;
  return {
    ...event,
    recurrence: { ...event.recurrence, exceptions: [...exceptions, day] },
  };
}

/** An occurrence changed alone: left out of its series, drawn as an event of its own. */
function detachOccurrence(
  events: AgendaEvent[],
  change: AgendaChange,
  day: string,
): AgendaEvent[] {
  const series = events.find((event) => event.id === change.id);
  if (!series) return events;
  const others = events.map((event) =>
    event === series ? withException(event, day) : event,
  );
  if (isRemoval(change)) return others;
  const { recurrence: _recurrence, ...single } = series;
  return [
    ...others,
    patchEvent({ ...single, id: occurrenceKey(series.id, day) }, change.patch),
  ];
}

/**
 * The events with a change laid over them: a new event added, one removed,
 * one patched, a series moved by its occurrence, or one occurrence detached
 * from its series. `timeZone` is the agenda's: a series without one of its
 * own moves in it.
 */
export function applyChange(
  events: AgendaEvent[],
  change: AgendaChange,
  timeZone = "UTC",
): AgendaEvent[] {
  if (isCreate(change)) {
    const created = eventOfCreate(change);
    return [...events.filter((event) => event.id !== created.id), created];
  }
  if (change.scope === "occurrence" && change.occurrence)
    return detachOccurrence(events, change, change.occurrence);
  if (isRemoval(change))
    return events.filter((event) => event.id !== change.id);
  const patch = (event: AgendaEvent) =>
    change.occurrence && event.recurrence
      ? patchSeries(event, change, timeZone)
      : patchEvent(event, change.patch);
  return events.map((event) => (event.id === change.id ? patch(event) : event));
}

/** The event id an edit's mark is under: the event it draws. */
function markKeyOf(edit: SaveEdit<AgendaEdit, AgendaEvent>): string {
  const { change } = edit;
  if (isCreate(change)) return change.tempId ?? edit.key;
  return edit.key;
}

/** The events read with every edit laid over them, and how each changed one shows it. */
export interface AgendaOverlay {
  events: AgendaEvent[];
  marks: Map<string, AgendaEditMark>;
}

/**
 * The events read with every edit not written laid over them, and how each
 * changed one shows it. An edit the route refused is not drawn: its event is
 * where it was.
 */
export function overlayEdits(
  events: AgendaEvent[],
  edits: SaveEdit<AgendaEdit, AgendaEvent>[],
  timeZone = "UTC",
): AgendaOverlay {
  let shown = events;
  const marks = new Map<string, AgendaEditMark>();
  for (const edit of edits) {
    if (edit.status === "refused") continue;
    shown = applyChange(shown, edit.change, timeZone);
    if (edit.status === "saving" && edit.queued)
      shown = applyChange(shown, edit.queued, timeZone);
    marks.set(markKeyOf(edit), {
      state: edit.status === "conflict" ? "conflict" : "saving",
      occurrence:
        edit.change.scope === "series" ? edit.change.occurrence : undefined,
    });
  }
  return { events: shown, marks };
}

/**
 * The change an Undo writes after `change` was written: the fields put back,
 * an event created removed (by the id the route gave it), one deleted
 * created again. `null` for what cannot be undone from here: a change of a
 * recurring event (the route detaches or moves occurrences its own way).
 */
export function inverseChange(
  change: AgendaChange,
  answeredId: string | undefined,
  newTempId: () => string,
): AgendaChange | null {
  if (change.occurrence) return null;
  if (change.kind === "create") {
    if (!answeredId) return null;
    return { kind: "delete", id: answeredId, previous: change.patch };
  }
  if (change.kind === "delete")
    return { kind: "create", tempId: newTempId(), patch: change.previous };
  return {
    kind: change.kind,
    id: change.id,
    patch: change.previous,
    previous: change.patch,
  };
}
