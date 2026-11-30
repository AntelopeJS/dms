import { randomUUID } from "node:crypto";
import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import type {
  AuditEvent,
  AuditEventPage,
  AuditEventQuery,
  StoredAuditEvent,
} from "@antelopejs/interface-dms/audit-trail";
import { AuditEventRow, auditEventsTableName } from "../tables";

const AT_INDEX = "at";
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
    await this.insert(row);
  }

  private matching(query: AuditEventQuery) {
    let rows = this.table.between(
      AT_INDEX,
      query.from ?? EPOCH,
      query.to ?? END_OF_TIME,
    );
    const { table, recordId, actorId } = query;
    if (table !== undefined) {
      rows = rows.filter((row) => row.key("table").eq(table));
    }
    if (recordId !== undefined) {
      rows = rows.filter((row) => row.key("recordId").eq(recordId));
    }
    if (actorId !== undefined) {
      rows = rows.filter((row) => row.key("actorId").eq(actorId));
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
