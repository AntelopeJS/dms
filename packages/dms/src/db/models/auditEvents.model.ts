import {
  type EventCondition,
  type EventMatch,
  type EventPath,
  GetEventStream,
  type NewEvent,
} from "@antelopejs/interface-event-store";
import {
  AUDIT_EVENT_COUNT_LIMIT,
  type AuditChoiceFilter,
  type AuditEvent,
  type AuditEventPage,
  type AuditEventQuery,
  type AuditTextFilter,
  type StoredAuditEvent,
} from "@antelopejs/interface-dms/audit-trail";
import { isString } from "@antelopejs/interface-dms/utils/internal/type-check";
import { AuditEventRow } from "../tables";

type AuditCondition = EventCondition<EventPath<AuditEventRow>>;

/** What an erased member's events name instead of them. */
export const ERASED_AUDIT_ACTOR_ID = "erased-member";

const TEXT_OPERATORS = {
  is: "eq",
  is_not: "ne",
  contains: "contains",
  not_contains: "notContains",
} as const;

function textCondition(
  field: EventPath<AuditEventRow>,
  filter: AuditTextFilter | undefined,
): AuditCondition[] {
  if (filter === undefined) return [];
  if (isString(filter)) return [{ field, op: "eq", value: filter }];
  return [{ field, op: TEXT_OPERATORS[filter.mode], value: filter.value }];
}

function choiceCondition(
  field: EventPath<AuditEventRow>,
  filter: AuditChoiceFilter<string> | undefined,
): AuditCondition[] {
  if (!filter) return [];
  return [{ field, op: TEXT_OPERATORS[filter.mode], value: filter.value }];
}

function matchOf(query: AuditEventQuery): EventMatch<AuditEventRow> {
  return {
    from: query.from,
    to: query.to,
    filter: [
      ...textCondition("table", query.table),
      ...textCondition("recordId", query.recordId),
      ...textCondition("actorId", query.actorId),
      ...textCondition("actor.name", query.actorName),
      ...choiceCondition("actor.kind", query.actorKind),
      ...choiceCondition("action", query.action),
    ],
  };
}

function storedEventOf(row: AuditEventRow, tenantId: string): StoredAuditEvent {
  const event: StoredAuditEvent = {
    id: row._id,
    tenantId,
    table: row.table,
    recordId: row.recordId,
    action: row.action,
    changedFields: row.changedFields,
    actor: row.actor,
    origin: row.origin,
    at: row.at,
  };
  if (row.before) event.before = row.before;
  if (row.after) event.after = row.after;
  if (row.valueKinds) event.valueKinds = row.valueKinds;
  if (row.recordLabel !== undefined) event.recordLabel = row.recordLabel;
  if (row.page) event.page = row.page;
  if (row.actionId) event.actionId = row.actionId;
  if (row.outcome) event.outcome = row.outcome;
  return event;
}

function rowOf(event: AuditEvent, now: Date): NewEvent<AuditEventRow> {
  return {
    table: event.table,
    recordId: event.recordId,
    action: event.action,
    actionId: event.actionId,
    outcome: event.outcome,
    changedFields: event.changedFields,
    before: event.before,
    after: event.after,
    valueKinds: event.valueKinds,
    recordLabel: event.recordLabel,
    actorId: event.actor.id,
    actor: event.actor,
    origin: event.origin,
    page: event.page,
    at: event.at ?? now,
  };
}

/**
 * A tenant's audit trail, in the event store the project runs. An event is
 * readable a few seconds after it was appended, not at once.
 */
export class AuditEventModel {
  private readonly events;

  constructor(private readonly tenantId: string) {
    this.events = GetEventStream(AuditEventRow, tenantId);
  }

  /** Stores `event`, stamped with `now` when it carries no date. */
  async append(event: AuditEvent, now = new Date()): Promise<void> {
    await this.appendAll([event], now);
  }

  /** Stores `events` in one write, each stamped with `now` when it carries no date. */
  async appendAll(events: AuditEvent[], now = new Date()): Promise<void> {
    await this.events.append(events.map((event) => rowOf(event, now)));
  }

  /**
   * One page of the events `query` matches, newest first, and how many match,
   * counted up to {@link AUDIT_EVENT_COUNT_LIMIT}.
   */
  async page(query: AuditEventQuery): Promise<AuditEventPage> {
    const match = matchOf(query);
    const [{ events }, counted] = await Promise.all([
      this.events.read({ ...match, offset: query.offset, limit: query.limit }),
      this.events.count({ ...match, limit: AUDIT_EVENT_COUNT_LIMIT + 1 }),
    ]);
    return {
      events: events.map((row) => storedEventOf(row, this.tenantId)),
      total: Math.min(counted, AUDIT_EVENT_COUNT_LIMIT),
      totalCapped: counted > AUDIT_EVENT_COUNT_LIMIT,
    };
  }

  /**
   * Reads the whole trail, newest first, in pages of up to `pageSize` events.
   * Events recorded meanwhile neither shift nor repeat the others.
   */
  async *export(pageSize: number): AsyncGenerator<StoredAuditEvent[]> {
    for await (const page of this.events.export({
      direction: "desc",
      pageSize,
    })) {
      yield page.map((row) => storedEventOf(row, this.tenantId));
    }
  }

  /**
   * Removes what names the member `userId` from their events: their id and
   * name give way to {@link ERASED_AUDIT_ACTOR_ID}, and the address and
   * browser they wrote from are dropped. The events, the records they name
   * and what changed stay.
   *
   * A rewrite sets one value on every event it matches, so each turn takes the
   * events that share the kind and the surface of the member's newest one.
   */
  async eraseActor(userId: string): Promise<void> {
    const named: AuditCondition = { field: "actorId", op: "eq", value: userId };
    for (;;) {
      const { events } = await this.events.read({
        filter: [named],
        fields: ["actor.kind", "origin.surface"],
        limit: 1,
      });
      if (events.length === 0) return;
      const [{ actor, origin }] = events;
      const { kind } = actor;
      const { surface } = origin;
      await this.events.rewrite({
        filter: [
          named,
          { field: "actor.kind", op: "eq", value: kind },
          { field: "origin.surface", op: "eq", value: surface },
        ],
        set: {
          actorId: ERASED_AUDIT_ACTOR_ID,
          actor: { kind, id: ERASED_AUDIT_ACTOR_ID, name: "" },
          origin: { surface },
        },
      });
    }
  }
}
