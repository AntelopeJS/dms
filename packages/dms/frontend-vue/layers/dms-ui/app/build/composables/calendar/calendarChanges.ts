import type {
  CalendarChange,
  CalendarEvent,
  CalendarEventPatch,
} from "../../../types/calendar.generated";
import type { SaveEdit } from "../block-save/saveTypes";
import type { CalendarEdit, CalendarOccurrenceState } from "./calendarModel";
import { occurrenceKey } from "./calendarRecurrence";
import { eventBounds } from "./calendarOccurrences";
import { CALENDAR_DEFAULT_DURATION_MINUTES } from "./calendarOptions";
import { mergePatch, patchEvent } from "./calendarPatch";
import {
  copyField,
  dataValue,
  PATCH_FIELDS,
  type CalendarPatchValue,
} from "./calendarPatchFields";
import {
  isSeriesPair,
  patchSeries,
  rebaseSeriesChange,
} from "./calendarSeries";
import { isDayKey } from "./calendarTime";

/** How an occurrence shows its change. */
export interface CalendarEditMark {
  state: CalendarOccurrenceState;
  /** The occurrence day the change is of, for a change of a whole series. */
  occurrence?: string;
}

const PATCH_KEYS: Array<keyof CalendarEventPatch> = [...PATCH_FIELDS, "data"];

/** What a change is written under: the new event's `tempId`, `<id>@<day>` for one occurrence alone, else the event id. */
export function calendarEditKey(change: CalendarChange): string {
  if (change.tempId && change.kind === "create") return change.tempId;
  if (change.scope === "occurrence" && change.occurrence && change.id)
    return occurrenceKey(change.id, change.occurrence);
  return change.id ?? change.tempId ?? "";
}

const isCreate = (change: CalendarChange) => change.kind === "create";
const isRemoval = (change: CalendarChange) => change.kind === "delete";

function sameValue(a: CalendarPatchValue, b: CalendarPatchValue): boolean {
  if (a === b) return true;
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/**
 * The fields `patch` sets, as `event` holds them: a change's `previous`. A
 * field the event does not hold is `null` (an Undo clears it again), and so
 * is a `data` key it does not hold; an absent `allDay` reads as the calendar
 * draws it, `true` when the event starts on a day.
 */
export function previousOf(
  event: CalendarEvent,
  patch: CalendarEventPatch | undefined,
): CalendarEventPatch {
  const previous: CalendarEventPatch = {};
  if (!patch) return previous;
  for (const key of PATCH_FIELDS)
    if (Object.hasOwn(patch, key)) copyField(previous, event, key);
  if (Object.hasOwn(patch, "allDay")) previous.allDay ??= isDayKey(event.start);
  if (Object.hasOwn(patch, "resourceIds")) previous.resourceIds ??= [];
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
export function eventFields(event: CalendarEvent): CalendarEventPatch {
  const fields: CalendarEventPatch = {};
  for (const key of PATCH_FIELDS)
    if (event[key] !== undefined) copyField(fields, event, key);
  if (event.data !== undefined) fields.data = event.data;
  return fields;
}

const TIME_KEYS: ReadonlySet<string> = new Set(["start", "end", "allDay"]);

const boundsOf = (times: CalendarEventPatch, timeZone: string) =>
  eventBounds(
    {
      id: "",
      title: "",
      start: times.start ?? "",
      end: times.end ?? undefined,
      allDay: times.allDay,
    },
    timeZone,
    CALENDAR_DEFAULT_DURATION_MINUTES,
  );

function drawnAlike(
  a: CalendarEventPatch,
  b: CalendarEventPatch,
  timeZone: string,
): boolean {
  const left = boundsOf(a, timeZone);
  const right = boundsOf(b, timeZone);
  if (!left || !right) return false;
  return (
    left.start === right.start &&
    left.end === right.end &&
    left.allDay === right.allDay
  );
}

function isNoop(change: CalendarChange, timeZone: string): boolean {
  const patch = change.patch ?? {};
  const previous = change.previous ?? {};
  const isSameTime = drawnAlike({ ...previous, ...patch }, previous, timeZone);
  return PATCH_KEYS.every((key) => {
    if (!Object.hasOwn(patch, key)) return true;
    if (isSameTime && TIME_KEYS.has(key)) return true;
    if (key !== "data") return sameValue(patch[key], previous[key]);
    const data = patch.data ?? {};
    return Object.keys(data).every((field) =>
      sameValue(data[field], previous.data?.[field]),
    );
  });
}

/** The kind two changes of one event make as one: an `update` wins, two of one kind keep it, else a `move`. */
export function mergedKind(
  existing: CalendarChange,
  next: CalendarChange,
): CalendarChange["kind"] {
  if (existing.kind === "update" || next.kind === "update") return "update";
  return existing.kind === next.kind ? next.kind : "move";
}

/**
 * Two changes of one event as one: a new event stays a `create` with the
 * fields of both, and a delete of it cancels both; a
 * delete keeps the fields as they were first, and names the day of the series
 * when the first change is of one occurrence; two edits keep the first
 * `previous`. `null` when they cancel out, or put the event back as it was.
 * `timeZone` is the series' zone, for two series changes made through
 * occurrences.
 */
export function mergeChanges(
  existing: CalendarChange,
  next: CalendarChange,
  timeZone = "UTC",
): CalendarChange | null {
  if (isRemoval(next)) {
    if (isCreate(existing)) return null;
    return {
      ...next,
      ...(existing.scope === "occurrence" && {
        id: existing.id,
        occurrence: existing.occurrence,
        scope: existing.scope,
      }),
      previous: mergePatch(next.previous, existing.previous),
    };
  }
  if (isCreate(existing))
    return { ...existing, patch: mergePatch(existing.patch, next.patch) };
  if (isRemoval(existing)) return next;
  const merged: CalendarChange = {
    ...existing,
    kind: mergedKind(existing, next),
    patch: isSeriesPair(existing, next)
      ? rebaseSeriesChange(existing, next, timeZone).patch
      : mergePatch(existing.patch, next.patch),
    previous: mergePatch(next.previous, existing.previous),
  };
  return isNoop(merged, timeZone) ? null : merged;
}

/** The event a `create` draws before the route answers it. */
function eventOfCreate(change: CalendarChange): CalendarEvent {
  return patchEvent(
    { title: "", start: "", id: change.tempId ?? change.id ?? "" },
    change.patch,
  );
}

function withException(event: CalendarEvent, day: string): CalendarEvent {
  if (!event.recurrence) return event;
  const exceptions = event.recurrence.exceptions ?? [];
  if (exceptions.includes(day)) return event;
  return {
    ...event,
    recurrence: { ...event.recurrence, exceptions: [...exceptions, day] },
  };
}

function detachOccurrence(
  events: CalendarEvent[],
  change: CalendarChange,
  day: string,
): CalendarEvent[] {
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
 * from its series. `timeZone` is the calendar's: a series without one of its
 * own moves in it.
 */
export function applyChange(
  events: CalendarEvent[],
  change: CalendarChange,
  timeZone = "UTC",
): CalendarEvent[] {
  if (isCreate(change)) {
    const created = eventOfCreate(change);
    return [...events.filter((event) => event.id !== created.id), created];
  }
  if (change.scope === "occurrence" && change.occurrence)
    return detachOccurrence(events, change, change.occurrence);
  if (isRemoval(change))
    return events.filter((event) => event.id !== change.id);
  const patch = (event: CalendarEvent) =>
    change.occurrence && event.recurrence
      ? patchSeries(event, change, timeZone)
      : patchEvent(event, change.patch);
  return events.map((event) => (event.id === change.id ? patch(event) : event));
}

/** The events read with every edit laid over them, and how each changed one shows it. */
export interface CalendarOverlay {
  events: CalendarEvent[];
  marks: Map<string, CalendarEditMark>;
}

/** How an edit shows by where it stands. A refused edit is not drawn, so its entry is not read. */
const MARK_STATES: Record<
  SaveEdit<CalendarEdit, CalendarEvent>["status"],
  CalendarOccurrenceState
> = {
  staged: "staged",
  saving: "saving",
  refused: "saving",
  conflict: "conflict",
};

/**
 * The events read with every edit not written laid over them, and how each
 * changed one shows it. An edit the route refused is not drawn: its event is
 * where it was.
 */
export function overlayEdits(
  events: CalendarEvent[],
  edits: SaveEdit<CalendarEdit, CalendarEvent>[],
  timeZone = "UTC",
): CalendarOverlay {
  let shown = events;
  const marks = new Map<string, CalendarEditMark>();
  for (const edit of edits) {
    if (edit.status === "refused") continue;
    shown = applyChange(shown, edit.change, timeZone);
    if (edit.status === "saving" && edit.queued)
      shown = applyChange(shown, edit.queued, timeZone);
    marks.set((isCreate(edit.change) && edit.change.tempId) || edit.key, {
      state: MARK_STATES[edit.status],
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
  change: CalendarChange,
  answeredId: string | undefined,
  newTempId: () => string,
): CalendarChange | null {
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
