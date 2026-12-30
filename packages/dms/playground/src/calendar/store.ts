import type {
  CalendarChange,
  CalendarChangeKind,
  CalendarData,
  CalendarEvent,
  CalendarSaveRequest,
  CalendarSaveResponse,
  CalendarSavedEvent,
} from "@antelopejs/interface-dms/base/calendar";
import {
  applyCalendarPatch,
  applyCalendarRecurringChange,
  isCalendarConflict,
  readCalendarQuery,
} from "@antelopejs/interface-dms/base/calendar-route";
import type {
  BlockSaveConflict,
  BlockSaveRefusal,
} from "@antelopejs/interface-dms/base/block-save";
import { z } from "zod";
import { eventsFor } from "./query";
import { type CalendarRefusal, conflict, notFound, refused } from "./save";
import { currentWeek, currentYear, DEMO_TIME_ZONE } from "./time";

/** What a rule reads: the change, the event before it, the events around. */
export interface RuleContext {
  change: CalendarChange;
  before?: CalendarEvent;
  events: CalendarEvent[];
}

/**
 * The server rules of a demo. Each is optional: a calendar without rules
 * writes every change as sent.
 */
export interface CalendarRules {
  /** Prefix of the ids the route gives new events (`team-new-1`). */
  idPrefix: string;
  /** Why the event, as the change would leave it, may not be written. */
  refuse?: (
    next: CalendarEvent,
    context: RuleContext,
  ) => CalendarRefusal | undefined;
  /** Why a stored event may be neither changed nor deleted. */
  lock?: (event: CalendarEvent) => CalendarRefusal | undefined;
  /** Fills what a created event leaves out (its category, its data). */
  complete?: (event: CalendarEvent) => CalendarEvent;
  /** The first day a change of a whole series may alter. The days before it stay as they were. */
  changeableFrom?: (series: CalendarEvent) => string | undefined;
}

interface SaveOutcome {
  written: Map<string, CalendarSavedEvent>;
  removed: Set<string>;
  errors: BlockSaveRefusal[];
  conflicts: BlockSaveConflict<CalendarEvent>[];
}

interface ChangeStep {
  change: CalendarChange;
  index: number;
  request: CalendarSaveRequest;
  outcome: SaveOutcome;
}

type ChangeApplier = (store: CalendarStore, step: ChangeStep) => void;

const CONFLICT = "This event was changed by someone else meanwhile.";
const GONE = "This event no longer exists.";
const NO_START = "A new event needs a start.";
const SERIES_OVER = "This series has no day left to change.";
const FIRST_REVISION = "1";
const MomentSchema = z.union([z.iso.date(), z.iso.datetime({ offset: true })]);

function revisionOf(event: CalendarEvent): string {
  return event.revision ?? FIRST_REVISION;
}

/** Why the start or the end a change writes is neither a day nor an ISO instant. */
function unreadableMoment({
  patch,
}: CalendarChange): CalendarRefusal | undefined {
  const field = (["start", "end"] as const).find(
    (name) =>
      patch?.[name] != null && !MomentSchema.safeParse(patch[name]).success,
  );
  return (
    field && { message: `The ${field} is not a date.`, field, retryable: false }
  );
}

/** What the seeds compute their dates from: the current week, or the current year. */
function seedAnchor(): string {
  return `${currentYear()} ${currentWeek()}`;
}

/**
 * A demo calendar kept in memory, reset to a seed. Each write stamps the
 * event's `revision`, one more than the stored one, so a change made on an
 * older revision is a conflict under `conflicts: "detect"`.
 */
export class CalendarStore {
  private stored: CalendarEvent[];
  private sequence = 0;
  private anchoredOn = seedAnchor();

  constructor(
    private readonly seed: () => CalendarEvent[],
    readonly rules: CalendarRules,
  ) {
    this.stored = seed();
  }

  /**
   * The events, reseeded first when the week or the year they were seeded for
   * is over: a demo relative to "this week" never shows last week's data, nor
   * one over the current year last year's.
   */
  get events(): CalendarEvent[] {
    if (seedAnchor() !== this.anchoredOn) this.reset();
    return this.stored;
  }

  /** Back to the seed, its dates computed again from today. */
  reset(): void {
    this.anchoredOn = seedAnchor();
    this.stored = this.seed();
    this.sequence = 0;
  }

  /** A fresh id for an event the route creates. */
  nextId(): string {
    this.sequence += 1;
    return `${this.rules.idPrefix}-new-${this.sequence}`;
  }

  find(id: string): CalendarEvent | undefined {
    return this.events.find((event) => event.id === id);
  }

  /** Stores an event with the revision after the stored one, and returns it. */
  put(event: CalendarEvent): CalendarEvent {
    const index = this.events.findIndex((other) => other.id === event.id);
    const stored = this.stored[index];
    const revision = stored
      ? String(Number(revisionOf(stored)) + 1)
      : FIRST_REVISION;
    const next = { ...event, revision };
    if (index < 0) this.stored.push(next);
    else this.stored[index] = next;
    return next;
  }

  /** Removes an event. */
  remove(id: string): void {
    this.stored = this.stored.filter((event) => event.id !== id);
  }

  /** Events as the route answers them, each with its revision. */
  answer<Event extends CalendarEvent>(events: Event[]): Event[] {
    return events.map((event) => ({ ...event, revision: revisionOf(event) }));
  }

  /** Events matching the query parameters of a list route, each with its revision. */
  list(params: URLSearchParams): CalendarData {
    return {
      events: this.answer(eventsFor(this.events, readCalendarQuery(params))),
    };
  }

  /** Applies a save request: each change is written, refused or answered as a conflict. */
  save(request: CalendarSaveRequest): CalendarSaveResponse {
    const outcome: SaveOutcome = {
      written: new Map(),
      removed: new Set(),
      errors: [],
      conflicts: [],
    };
    request.changes.forEach((change, index) => {
      const unreadable = unreadableMoment(change);
      if (unreadable) {
        outcome.errors.push(refused(index, unreadable));
        return;
      }
      APPLIERS[change.kind](this, { change, index, request, outcome });
    });
    return {
      events: this.answer([...outcome.written.values()]),
      removed: [...outcome.removed],
      errors: outcome.errors,
      conflicts: outcome.conflicts,
    };
  }
}

function writeFor(
  store: CalendarStore,
  step: ChangeStep,
  event: CalendarEvent,
  tempId?: string,
): void {
  const next = store.put(event);
  step.outcome.removed.delete(next.id);
  step.outcome.written.set(next.id, tempId ? { ...next, tempId } : next);
}

function dropFor(store: CalendarStore, step: ChangeStep, id: string): void {
  store.remove(id);
  step.outcome.written.delete(id);
  step.outcome.removed.add(id);
}

function allowed(
  store: CalendarStore,
  step: ChangeStep,
  next: CalendarEvent,
  before?: CalendarEvent,
): boolean {
  const refusal = store.rules.refuse?.(next, {
    change: step.change,
    before,
    events: store.events,
  });
  if (!refusal) return true;
  step.outcome.errors.push(refused(step.index, refusal));
  return false;
}

function targetOf(
  store: CalendarStore,
  step: ChangeStep,
): CalendarEvent | undefined {
  const current = store.find(step.change.id ?? "");
  if (!current) {
    step.outcome.errors.push(notFound(step.index, GONE));
    return undefined;
  }
  const locked = store.rules.lock?.(current);
  if (locked) {
    step.outcome.errors.push(refused(step.index, locked));
    return undefined;
  }
  const [answered = current] = store.answer([current]);
  if (isCalendarConflict(step.request, step.change, answered)) {
    step.outcome.conflicts.push(conflict(step.index, CONFLICT, answered));
    return undefined;
  }
  return current;
}

function createEvent(store: CalendarStore, step: ChangeStep): void {
  const patch = step.change.patch ?? {};
  if (!patch.start) {
    step.outcome.errors.push(refused(step.index, { message: NO_START }));
    return;
  }
  const base = applyCalendarPatch(
    { id: store.nextId(), title: "", start: patch.start },
    patch,
  );
  const next = store.rules.complete?.(base) ?? base;
  if (!allowed(store, step, next)) return;
  writeFor(store, step, next, step.change.tempId);
}

function splitId(series: CalendarEvent, change: CalendarChange, from?: string) {
  if (change.scope === "series") return `${series.id}-before-${from}`;
  return `${series.id}-${change.occurrence}`;
}

function recurringWrite(
  store: CalendarStore,
  step: ChangeStep,
  series: CalendarEvent,
): void {
  const changeableFrom = store.rules.changeableFrom?.(series);
  const { events, removed } = applyCalendarRecurringChange(
    series,
    step.change,
    {
      id: splitId(series, step.change, changeableFrom),
      timeZone: DEMO_TIME_ZONE,
      ...(changeableFrom && { changeableFrom }),
    },
  );
  if (!events.length && !removed.length) {
    step.outcome.errors.push(refused(step.index, { message: SERIES_OVER }));
    return;
  }
  const checked = step.change.kind === "delete" ? [] : events;
  if (!checked.every((event) => allowed(store, step, event, series))) return;
  for (const id of removed) dropFor(store, step, id);
  for (const event of events) writeFor(store, step, event);
}

function changeEvent(store: CalendarStore, step: ChangeStep): void {
  const current = targetOf(store, step);
  if (!current) return;
  if (step.change.occurrence && current.recurrence) {
    recurringWrite(store, step, current);
    return;
  }
  if (step.change.kind === "delete") {
    dropFor(store, step, current.id);
    return;
  }
  const next = applyCalendarPatch(current, step.change.patch);
  if (!allowed(store, step, next, current)) return;
  writeFor(store, step, next);
}

const APPLIERS: Record<CalendarChangeKind, ChangeApplier> = {
  create: createEvent,
  update: changeEvent,
  move: changeEvent,
  resize: changeEvent,
  delete: changeEvent,
};
