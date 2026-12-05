import { randomUUID } from "node:crypto";
import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import {
  AUDIT_EVENT_COUNT_LIMIT,
  type AuditEvent,
  type AuditEventPage,
  type AuditEventQuery,
  type AuditTextFilter,
  type StoredAuditEvent,
} from "@antelopejs/interface-dms/audit-trail";
import { isString } from "@antelopejs/interface-dms/utils/internal/type-check";
import {
  AUDIT_EVENTS_ORDER_INDEX,
  AuditEventRow,
  auditEventsTableName,
  RECORD_HISTORY_INDEX,
} from "../tables";
import { escapeRegex } from "./notification-feed-filter";

const AT_INDEX = "at";
/** A text filter of an audit query. */
type AuditTextFilterKey = keyof Pick<
  AuditEventQuery,
  "table" | "recordId" | "actorId" | "actorName"
>;

const TEXT_FILTERS: AuditTextFilterKey[] = [
  "table",
  "recordId",
  "actorId",
  "actorName",
];
const EPOCH = new Date(0);
const END_OF_TIME = new Date(8_640_000_000_000_000);
const NEXT_MILLISECOND = 1;

/** What an erased member's events name instead of them. */
export const ERASED_AUDIT_ACTOR_ID = "erased-member";

type AuditTextMatch = Exclude<AuditTextFilter, string>;

/** Where a reader paging through the whole trail, newest first, stopped. */
export interface AuditEventCursor {
  at: Date;
  id: string;
}

function textMatchOf(filter: AuditTextFilter): AuditTextMatch {
  return isString(filter) ? { mode: "is", value: filter } : filter;
}

function exactValueOf(filter: AuditTextFilter | undefined): string | undefined {
  if (filter === undefined) return undefined;
  const { mode, value } = textMatchOf(filter);
  return mode === "is" ? value : undefined;
}

function containsPattern(text: string): string {
  return `(?i)${escapeRegex(text)}`;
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

function rowOf(event: AuditEvent, now: Date): Partial<AuditEventRow> {
  const row: Partial<AuditEventRow> = {
    _id: randomUUID(),
    table: event.table,
    recordId: event.recordId,
    action: event.action,
    changedFields: event.changedFields,
    actorId: event.actor.id,
    actor: event.actor,
    origin: event.origin,
    at: event.at ?? now,
  };
  if (event.before) row.before = event.before;
  if (event.after) row.after = event.after;
  if (event.valueKinds) row.valueKinds = event.valueKinds;
  if (event.recordLabel !== undefined) row.recordLabel = event.recordLabel;
  if (event.page) row.page = event.page;
  if (event.actionId) row.actionId = event.actionId;
  if (event.outcome) row.outcome = event.outcome;
  return row;
}

/** A tenant's audit trail: open it with `GetModel(AuditEventModel, tenantId)`. */
export class AuditEventModel extends BasicDataModel(
  AuditEventRow,
  auditEventsTableName,
) {
  /** Stores `event`, stamped with `now` when it carries no date. */
  async append(event: AuditEvent, now = new Date()): Promise<void> {
    await this.appendAll([event], now);
  }

  /** Stores `events` in one write, each stamped with `now` when it carries no date. */
  async appendAll(events: AuditEvent[], now = new Date()): Promise<void> {
    if (events.length === 0) return;
    await this.insert(events.map((event) => rowOf(event, now)));
  }

  /**
   * The events a record or an actor named exactly start from their own
   * index (a record's by its table and id, an actor's by its id and date);
   * any other query reads the date range.
   */
  private source(query: AuditEventQuery) {
    const table = exactValueOf(query.table);
    const recordId = exactValueOf(query.recordId);
    const actorId = exactValueOf(query.actorId);
    const indexed =
      table !== undefined && recordId !== undefined
        ? this.table.getAll([table, recordId], RECORD_HISTORY_INDEX)
        : actorId !== undefined
          ? this.table.getAll(actorId, "actorId")
          : undefined;
    if (!indexed) {
      return this.table.between(
        AT_INDEX,
        query.from ?? EPOCH,
        query.to ?? END_OF_TIME,
      );
    }
    const { from, to } = query;
    if (from === undefined && to === undefined) return indexed;
    return indexed.filter((row) =>
      row
        .key("at")
        .ge(from ?? EPOCH)
        .and(row.key("at").lt(to ?? END_OF_TIME)),
    );
  }

  private matching(query: AuditEventQuery) {
    let rows = this.source(query);
    for (const key of TEXT_FILTERS) {
      const filter = query[key];
      if (filter === undefined) continue;
      const { mode, value } = textMatchOf(filter);
      rows = rows.filter((row) => {
        const stored =
          key === "actorName" ? row.key("actor").key("name") : row.key(key);
        switch (mode) {
          case "is":
            return stored.eq(value);
          case "is_not":
            return stored.ne(value);
          case "contains":
            return stored.downcase().match(containsPattern(value));
          case "not_contains":
            return stored.downcase().match(containsPattern(value)).not();
        }
      });
    }
    const { action, actorKind } = query;
    if (action) {
      rows = rows.filter((row) =>
        action.mode === "is"
          ? row.key("action").eq(action.value)
          : row.key("action").ne(action.value),
      );
    }
    if (actorKind) {
      rows = rows.filter((row) => {
        const kind = row.key("actor").key("kind");
        return actorKind.mode === "is"
          ? kind.eq(actorKind.value)
          : kind.ne(actorKind.value);
      });
    }
    return rows;
  }

  private eventsOf(rows: AuditEventRow[], tenantId: string) {
    return rows
      .map((row) => AuditEventModel.fromDatabase(row))
      .filter((row): row is AuditEventRow => row !== undefined)
      .map((row) => storedEventOf(row, tenantId));
  }

  /**
   * One page of the events `query` matches, newest first, and how many match,
   * counted up to {@link AUDIT_EVENT_COUNT_LIMIT}.
   */
  async page(query: AuditEventQuery): Promise<AuditEventPage> {
    const offset = query.offset ?? 0;
    const [rows, counted] = await Promise.all([
      this.matching(query)
        .orderBy(AT_INDEX, "desc")
        .slice(offset, offset + query.limit)
        .run(),
      this.matching(query)
        .slice(0, AUDIT_EVENT_COUNT_LIMIT + 1)
        .count()
        .run(),
    ]);
    return {
      events: this.eventsOf(rows, query.tenantId),
      total: Math.min(counted, AUDIT_EVENT_COUNT_LIMIT),
      totalCapped: counted > AUDIT_EVENT_COUNT_LIMIT,
    };
  }

  /**
   * Up to `limit` events of the whole trail, newest first, after `cursor`,
   * the last event a previous call answered: the newest when it is left out.
   */
  async after(
    tenantId: string,
    cursor: AuditEventCursor | undefined,
    limit: number,
  ): Promise<StoredAuditEvent[]> {
    const until = cursor
      ? new Date(cursor.at.getTime() + NEXT_MILLISECOND)
      : END_OF_TIME;
    let rows = this.table.between(AT_INDEX, EPOCH, until);
    if (cursor) {
      rows = rows.filter((row) =>
        row.key("at").lt(cursor.at).or(row.key("_id").lt(cursor.id)),
      );
    }
    const page = await rows
      .orderBy(AUDIT_EVENTS_ORDER_INDEX, "desc")
      .slice(0, limit)
      .run();
    return this.eventsOf(page, tenantId);
  }

  /**
   * Removes what names the member `userId` from their events: their id and
   * name give way to {@link ERASED_AUDIT_ACTOR_ID}, and the address and
   * browser they wrote from are dropped. The events, the records they name
   * and what changed stay.
   */
  async eraseActor(userId: string): Promise<void> {
    await this.table
      .getAll(userId, "actorId")
      .update((row) => ({
        actorId: ERASED_AUDIT_ACTOR_ID,
        actor: {
          kind: row.key("actor").key("kind"),
          id: ERASED_AUDIT_ACTOR_ID,
          name: "",
        },
        origin: { surface: row.key("origin").key("surface") },
      }))
      .run();
  }

  /** Deletes the events recorded before `threshold`. */
  async purgeBefore(threshold: Date): Promise<void> {
    await this.table.between(AT_INDEX, EPOCH, threshold).delete().run();
  }

  /** Deletes every event of the tenant. */
  async purgeAll(): Promise<void> {
    await this.table.delete().run();
  }
}
