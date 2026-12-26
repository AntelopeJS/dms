import {
  type EventCondition,
  type EventMatch,
  type EventPath,
  GetEventRollup,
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
import { tenantMembersTableName } from "@antelopejs/interface-dms/db";
import { isString } from "@antelopejs/interface-dms/utils/internal/type-check";
import { runInBatches } from "../../utils/run-in-batches/index";
import { AuditActorDays, AuditEventRow } from "../tables";
import {
  AUDIT_VALUE_FIELDS,
  type AuditRedaction,
  type AuditValues,
  ERASED_AUDIT_ACTOR_ID,
} from "./audit-redaction";

type AuditCondition = EventCondition<EventPath<AuditEventRow>>;

const VALUES_PAGE_SIZE = 1000;
const REWRITES_AT_ONCE = 10;
const IDS_PER_REWRITE = 1000;
const LARGEST_SHARE_READ_BY_ACTOR = 0.25;

/**
 * The events to rewrite, those that take the same values together: a rewrite
 * sets one value on every event it matches.
 */
class Rewrites {
  private readonly byValues = new Map<
    string,
    { set: Partial<AuditValues>; ids: string[] }[]
  >();

  add(id: string, set: Partial<AuditValues>): void {
    if (Object.keys(set).length === 0) return;
    const key = JSON.stringify(set);
    const groups = this.byValues.get(key) ?? [];
    let group = groups.at(-1);
    if (!group || group.ids.length >= IDS_PER_REWRITE) {
      group = { set, ids: [] };
      groups.push(group);
      this.byValues.set(key, groups);
    }
    group.ids.push(id);
  }

  all(): { set: Partial<AuditValues>; ids: string[] }[] {
    return [...this.byValues.values()].flat();
  }
}

const TEXT_OPERATORS = {
  is: "eq",
  is_not: "ne",
  contains: "contains",
  not_contains: "notContains",
} as const;

function textCondition<Field extends string>(
  field: Field,
  filter: AuditTextFilter | undefined,
): EventCondition<Field>[] {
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

function matchOf(
  query: AuditEventQuery,
  actorIds: string[] | undefined,
): EventMatch<AuditEventRow> {
  return {
    from: query.from,
    to: query.to,
    filter: [
      ...(actorIds
        ? [{ field: "actorId", op: "in", value: actorIds } as const]
        : []),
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
    const actorIds = await this.actorsToReadBy(query.actorName);
    if (actorIds?.length === 0) {
      return { events: [], total: 0, totalCapped: false };
    }
    const match = matchOf(query, actorIds);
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

  private async actorsToReadBy(
    filter: AuditTextFilter | undefined,
  ): Promise<string[] | undefined> {
    if (filter === undefined) return undefined;
    const days = GetEventRollup(AuditActorDays, this.tenantId);
    const [actors, [trail]] = await Promise.all([
      days.read({
        filter: textCondition("name", filter),
        groupBy: ["actorId"],
      }),
      days.read({ groupBy: [] }),
    ]);
    const matching = actors.reduce((sum, { events }) => sum + events, 0);
    if (matching > trail.events * LARGEST_SHARE_READ_BY_ACTOR) return undefined;
    return actors.flatMap(({ actorId }) =>
      isString(actorId) ? [actorId] : [],
    );
  }

  /** Every name the member `userId` wrote under, as their events hold it. */
  async actorNames(userId: string): Promise<string[]> {
    const rows = await this.events.aggregate({
      filter: [{ field: "actorId", op: "eq", value: userId }],
      groupBy: { name: "actor.name" },
      measures: { events: "count" },
    });
    return rows.flatMap(({ name }) => (isString(name) ? [name] : []));
  }

  /** The ids of the users whose membership of the workspace has an event, but for those erased from it. */
  async memberIds(): Promise<string[]> {
    const rows = await this.events.aggregate({
      filter: [{ field: "table", op: "eq", value: tenantMembersTableName }],
      groupBy: { recordId: "recordId" },
      measures: { events: "count" },
    });
    const prefix = `${this.tenantId}:`;
    return rows
      .flatMap(({ recordId }) =>
        recordId?.startsWith(prefix) ? [recordId.slice(prefix.length)] : [],
      )
      .filter((userId) => userId && userId !== ERASED_AUDIT_ACTOR_ID);
  }

  /**
   * Reads who made each event and what it says was written, page by page: of
   * the whole trail, or of the records `recordIds`.
   */
  values(recordIds?: string[]) {
    return this.events.export({
      filter: recordIds && [{ field: "recordId", op: "in", value: recordIds }],
      fields: ["actorId", ...AUDIT_VALUE_FIELDS],
      pageSize: VALUES_PAGE_SIZE,
    });
  }

  /**
   * Reads the whole trail once and rewrites the values of the events `redact`
   * answers new ones for, when the member took part in this workspace: they
   * belonged to it, or an event shows it.
   *
   * With a membership or an event of theirs, both of which outlive the
   * rewrites, each page is rewritten before the next is read. Otherwise only an
   * event about them can show it, so the rewrites wait for the whole read and
   * those events are rewritten last: a run a stop cut still finds them.
   */
  async redact(
    redact: (event: AuditValues & { actorId: string }) => AuditRedaction,
    { userId, member }: { userId: string; member: boolean },
  ): Promise<void> {
    const known = member || (await this.hasEventOf(userId));
    let tookPart = known;
    let others = new Rewrites();
    let theirs = new Rewrites();
    for await (const page of this.values()) {
      for (const event of page) {
        const { byMember, set } = redact(event);
        tookPart ||= byMember;
        (byMember ? theirs : others).add(event._id, set);
      }
      if (!known) continue;
      await this.apply([others, theirs]);
      others = new Rewrites();
      theirs = new Rewrites();
    }
    if (tookPart) await this.apply([others, theirs]);
  }

  private async hasEventOf(userId: string): Promise<boolean> {
    const count = await this.events.count({
      filter: [{ field: "actorId", op: "eq", value: userId }],
      limit: 1,
    });
    return count > 0;
  }

  /** Runs each of `batches` in turn, a few rewrites at a time. */
  private async apply(batches: Rewrites[]): Promise<void> {
    for (const rewrites of batches) {
      await runInBatches(rewrites.all(), REWRITES_AT_ONCE, ({ set, ids }) =>
        this.events.rewrite({
          filter: [{ field: "_id", op: "in", value: ids }],
          set,
        }),
      );
    }
  }

  /**
   * Removes what names the member `userId` from their events: their id and
   * name give way to {@link ERASED_AUDIT_ACTOR_ID}, and the address and
   * browser they wrote from are dropped. The events, the records they name
   * and what changed stay. {@link redact} takes them out of the values.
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
