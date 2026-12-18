import {
  type AgendaChange,
  type AgendaChangeKind,
  type AgendaSavedEvent,
  type AgendaSaveRequest,
  type AgendaSaveResponse,
  applyAgendaPatch,
  applyAgendaRecurringChange,
  isAgendaConflict,
} from "@antelopejs/interface-dms/base/full-agenda";
import type { AgendaEvent } from "@antelopejs/interface-dms/base/full-agenda-types";
import type {
  BlockSaveConflict,
  BlockSaveRefusal,
} from "@antelopejs/interface-dms/base/block-save";
import { type AgendaRefusal, conflict, notFound, refused } from "./save";
import { currentWeek, DEMO_TIME_ZONE } from "./time";

/** What a rule reads: the change, the event before it, the events around. */
export interface RuleContext {
  change: AgendaChange;
  before?: AgendaEvent;
  events: AgendaEvent[];
}

/**
 * The server rules of a demo. Each is optional: an agenda without rules
 * writes every change as sent.
 */
export interface AgendaRules {
  /** Prefix of the ids the route gives new events (`team-new-1`). */
  idPrefix: string;
  /** Why the event, as the change would leave it, may not be written. */
  refuse?: (
    next: AgendaEvent,
    context: RuleContext,
  ) => AgendaRefusal | undefined;
  /** Fills what a created event leaves out (its calendar, its data). */
  complete?: (event: AgendaEvent) => AgendaEvent;
  /** The first day a change of a whole series may alter. The days before it stay as they were. */
  changeableFrom?: (series: AgendaEvent) => string | undefined;
}

interface SaveOutcome {
  written: Map<string, AgendaSavedEvent>;
  removed: Set<string>;
  errors: BlockSaveRefusal[];
  conflicts: BlockSaveConflict<AgendaEvent>[];
}

interface ChangeStep {
  change: AgendaChange;
  index: number;
  request: AgendaSaveRequest;
  outcome: SaveOutcome;
}

type ChangeApplier = (store: AgendaStore, step: ChangeStep) => void;

const CONFLICT = "This event was changed by someone else meanwhile.";
const GONE = "This event no longer exists.";
const NO_START = "A new event needs a start.";
const SERIES_OVER = "This series has no day left to change.";
const FIRST_REVISION = "1";

function revisionOf(event: AgendaEvent): string {
  return event.revision ?? FIRST_REVISION;
}

/**
 * A demo agenda kept in memory, reset to a seed. Each write stamps the
 * event's `revision`, one more than the stored one, so a change made on an
 * older revision is a conflict under `conflicts: "detect"`.
 */
export class AgendaStore {
  private stored: AgendaEvent[];
  private sequence = 0;
  private anchoredOn = currentWeek();

  constructor(
    private readonly seed: () => AgendaEvent[],
    readonly rules: AgendaRules,
  ) {
    this.stored = seed();
  }

  /**
   * The events, reseeded first when the week they were seeded for is over: a
   * demo relative to "this week" never shows last week's data.
   */
  get events(): AgendaEvent[] {
    if (currentWeek() !== this.anchoredOn) this.reset();
    return this.stored;
  }

  /** Back to the seed, its dates computed again from today. */
  reset(): void {
    this.anchoredOn = currentWeek();
    this.stored = this.seed();
    this.sequence = 0;
  }

  /** A fresh id for an event the route creates. */
  nextId(): string {
    this.sequence += 1;
    return `${this.rules.idPrefix}-new-${this.sequence}`;
  }

  find(id: string): AgendaEvent | undefined {
    return this.events.find((event) => event.id === id);
  }

  /** Stores an event with the revision after the stored one, and returns it. */
  put(event: AgendaEvent): AgendaEvent {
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
  answer<Event extends AgendaEvent>(events: Event[]): Event[] {
    return events.map((event) => ({ ...event, revision: revisionOf(event) }));
  }

  /** Applies a save request: each change is written, refused or answered as a conflict. */
  save(request: AgendaSaveRequest): AgendaSaveResponse {
    const outcome: SaveOutcome = {
      written: new Map(),
      removed: new Set(),
      errors: [],
      conflicts: [],
    };
    request.changes.forEach((change, index) => {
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
  store: AgendaStore,
  step: ChangeStep,
  event: AgendaEvent,
  tempId?: string,
): void {
  const next = store.put(event);
  step.outcome.removed.delete(next.id);
  step.outcome.written.set(next.id, tempId ? { ...next, tempId } : next);
}

function dropFor(store: AgendaStore, step: ChangeStep, id: string): void {
  store.remove(id);
  step.outcome.written.delete(id);
  step.outcome.removed.add(id);
}

function allowed(
  store: AgendaStore,
  step: ChangeStep,
  next: AgendaEvent,
  before?: AgendaEvent,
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
  store: AgendaStore,
  step: ChangeStep,
): AgendaEvent | undefined {
  const current = store.find(step.change.id ?? "");
  if (!current) {
    step.outcome.errors.push(notFound(step.index, GONE));
    return undefined;
  }
  const [answered = current] = store.answer([current]);
  if (isAgendaConflict(step.request, step.change, answered)) {
    step.outcome.conflicts.push(conflict(step.index, CONFLICT, answered));
    return undefined;
  }
  return current;
}

function createEvent(store: AgendaStore, step: ChangeStep): void {
  const patch = step.change.patch ?? {};
  if (!patch.start) {
    step.outcome.errors.push(refused(step.index, { message: NO_START }));
    return;
  }
  const base = applyAgendaPatch(
    { id: store.nextId(), title: "", start: patch.start },
    patch,
  );
  const next = store.rules.complete?.(base) ?? base;
  if (!allowed(store, step, next)) return;
  writeFor(store, step, next, step.change.tempId);
}

function splitId(series: AgendaEvent, change: AgendaChange, from?: string) {
  if (change.scope === "series") return `${series.id}-before-${from}`;
  return `${series.id}-${change.occurrence}`;
}

function recurringWrite(
  store: AgendaStore,
  step: ChangeStep,
  series: AgendaEvent,
): void {
  const changeableFrom = store.rules.changeableFrom?.(series);
  const { events, removed } = applyAgendaRecurringChange(series, step.change, {
    id: splitId(series, step.change, changeableFrom),
    timeZone: DEMO_TIME_ZONE,
    ...(changeableFrom && { changeableFrom }),
  });
  if (!events.length && !removed.length) {
    step.outcome.errors.push(refused(step.index, { message: SERIES_OVER }));
    return;
  }
  const checked = step.change.kind === "delete" ? [] : events;
  if (!checked.every((event) => allowed(store, step, event, series))) return;
  for (const id of removed) dropFor(store, step, id);
  for (const event of events) writeFor(store, step, event);
}

function changeEvent(store: AgendaStore, step: ChangeStep): void {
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
  const next = applyAgendaPatch(current, step.change.patch);
  if (!allowed(store, step, next, current)) return;
  writeFor(store, step, next);
}

const APPLIERS: Record<AgendaChangeKind, ChangeApplier> = {
  create: createEvent,
  update: changeEvent,
  move: changeEvent,
  resize: changeEvent,
  delete: changeEvent,
};
