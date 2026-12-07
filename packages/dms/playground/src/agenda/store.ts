import type { AgendaEvent } from "@antelopejs/interface-dms/base/full-agenda-types";
import type {
  AgendaChange,
  AgendaChangeKind,
  AgendaSavedEvent,
  AgendaSaveResponse,
} from "@antelopejs/interface-dms/base/full-agenda-save";
import type {
  BlockSaveConflict,
  BlockSaveRefusal,
} from "@antelopejs/interface-dms/base/block-save";
import { applyPatch } from "./patch";
import { recurringChange, withException } from "./recurring";
import {
  type AgendaRefusal,
  type AgendaSaveInput,
  conflict,
  notFound,
  refused,
} from "./save";
import { currentWeek } from "./time";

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
}

/** What the changes of one request did, gathered while they apply. */
interface SaveOutcome {
  written: Map<string, AgendaSavedEvent>;
  removed: Set<string>;
  errors: BlockSaveRefusal[];
  conflicts: BlockSaveConflict<AgendaEvent>[];
}

/** One change applied to the stored events. */
interface ChangeStep {
  change: AgendaChange;
  index: number;
  input: AgendaSaveInput;
  outcome: SaveOutcome;
}

type ChangeApplier = (store: AgendaStore, step: ChangeStep) => void;

const CONFLICT = "This event was changed by someone else meanwhile.";
const GONE = "This event no longer exists.";
const NO_START = "A new event needs a start.";
const FIRST_REVISION = "1";

/** The revision of an event the route never stamped. */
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
  save(input: AgendaSaveInput): AgendaSaveResponse {
    const outcome: SaveOutcome = {
      written: new Map(),
      removed: new Set(),
      errors: [],
      conflicts: [],
    };
    input.changes.forEach((change, index) => {
      APPLIERS[change.kind](this, { change, index, input, outcome });
    });
    return {
      events: this.answer([...outcome.written.values()]),
      removed: [...outcome.removed],
      errors: outcome.errors,
      conflicts: outcome.conflicts,
    };
  }
}

/** Writes an event of a save request, and answers it with the change's `tempId`. */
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

/** Removes an event of a save request. */
function dropFor(store: AgendaStore, step: ChangeStep, id: string): void {
  store.remove(id);
  step.outcome.written.delete(id);
  step.outcome.removed.add(id);
}

/** Whether the rules let the event be written as the change leaves it; a refusal is answered under its index. */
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

/** The stored event a change names, or the answer that says it is gone or moved. */
function targetOf(
  store: AgendaStore,
  step: ChangeStep,
): AgendaEvent | undefined {
  const current = store.find(step.change.id ?? "");
  if (!current) {
    step.outcome.errors.push(notFound(step.index, GONE));
    return undefined;
  }
  const seen = step.change.revision;
  if (step.input.detectsConflicts && seen && seen !== revisionOf(current)) {
    const [answered] = store.answer([current]);
    step.outcome.conflicts.push(
      conflict(step.index, CONFLICT, answered ?? current),
    );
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
  const base = applyPatch(
    { id: store.nextId(), title: "", start: patch.start },
    patch,
  );
  const next = store.rules.complete?.(base) ?? base;
  if (!allowed(store, step, next)) return;
  writeFor(store, step, next, step.change.tempId);
}

function changeEvent(store: AgendaStore, step: ChangeStep): void {
  const current = targetOf(store, step);
  if (!current) return;
  if (step.change.occurrence && current.recurrence) {
    const detachedId = `${current.id}-${step.change.occurrence}`;
    const written = recurringChange(current, step.change, detachedId);
    if (!written.every((event) => allowed(store, step, event, current))) {
      return;
    }
    for (const event of written) writeFor(store, step, event);
    return;
  }
  const next = applyPatch(current, step.change.patch);
  if (!allowed(store, step, next, current)) return;
  writeFor(store, step, next);
}

function deleteEvent(store: AgendaStore, step: ChangeStep): void {
  const current = targetOf(store, step);
  if (!current) return;
  const { occurrence, scope } = step.change;
  if (occurrence && current.recurrence && scope !== "series") {
    writeFor(store, step, withException(current, occurrence));
    return;
  }
  dropFor(store, step, current.id);
}

const APPLIERS: Record<AgendaChangeKind, ChangeApplier> = {
  create: createEvent,
  update: changeEvent,
  move: changeEvent,
  resize: changeEvent,
  delete: deleteEvent,
};
