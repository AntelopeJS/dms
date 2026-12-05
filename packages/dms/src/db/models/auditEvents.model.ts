import { randomUUID } from "node:crypto";
import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import type {
  AuditEvent,
  AuditEventPage,
  AuditEventQuery,
  AuditTextFilter,
  StoredAuditEvent,
} from "@antelopejs/interface-dms/audit-trail";
import { isString } from "@antelopejs/interface-dms/utils/internal/type-check";
import { AuditEventRow, auditEventsTableName } from "../tables";
import { escapeRegex } from "./notification-feed-filter";

const AT_INDEX = "at";
const TEXT_FIELDS = ["table", "recordId", "actorId"] as const;

type AuditTextMatch = Exclude<AuditTextFilter, string>;

function textMatchOf(filter: AuditTextFilter): AuditTextMatch {
  return isString(filter) ? { mode: "is", value: filter } : filter;
}

function containsPattern(text: string): string {
  return `(?i)${escapeRegex(text)}`;
}
const EPOCH = new Date(0);
const END_OF_TIME = new Date(8_640_000_000_000_000);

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
  if (row.actionId) event.actionId = row.actionId;
  if (row.outcome) event.outcome = row.outcome;
  return event;
}

/** A tenant's audit trail: open it with `GetModel(AuditEventModel, tenantId)`. */
export class AuditEventModel extends BasicDataModel(
  AuditEventRow,
  auditEventsTableName,
) {
  /** Stores `event`, stamped with `now` when it carries no date. */
  async append(event: AuditEvent, now = new Date()): Promise<void> {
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
    if (event.actionId) row.actionId = event.actionId;
    if (event.outcome) row.outcome = event.outcome;
    await this.insert(row);
  }

  private matching(query: AuditEventQuery) {
    let rows = this.table.between(
      AT_INDEX,
      query.from ?? EPOCH,
      query.to ?? END_OF_TIME,
    );
    for (const field of TEXT_FIELDS) {
      const filter = query[field];
      if (filter === undefined) continue;
      const { mode, value } = textMatchOf(filter);
      rows = rows.filter((row) => {
        const stored = row.key(field);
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
    return rows;
  }

  /** One page of the events `query` matches, newest first, and their total. */
  async page(query: AuditEventQuery): Promise<AuditEventPage> {
    const offset = query.offset ?? 0;
    const [rows, total] = await Promise.all([
      this.matching(query)
        .orderBy(AT_INDEX, "desc")
        .slice(offset, offset + query.limit)
        .run(),
      this.matching(query).count().run(),
    ]);
    const events = rows
      .map((row) => AuditEventModel.fromDatabase(row))
      .filter((row): row is AuditEventRow => row !== undefined)
      .map((row) => storedEventOf(row, query.tenantId));
    return { events, total };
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
