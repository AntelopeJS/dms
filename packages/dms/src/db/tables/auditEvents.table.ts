import {
  Field,
  Index,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import type {
  AuditAction,
  AuditActor,
  AuditOrigin,
  AuditOutcome,
  AuditPage,
  AuditRecordLabel,
  AuditValueKind,
} from "@antelopejs/interface-dms/audit-trail";
import { TENANT_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import type { JsonValue } from "@antelopejs/interface-dms/json";

export const auditEventsTableName = "audit_events";

/** Serves a record's history: its table and row id. */
export const RECORD_HISTORY_INDEX = "table_recordId";
/** Serves what one actor did, by date: the actor's id leads it. */
const ACTOR_HISTORY_INDEX = "actorId_at";
/**
 * Orders the whole trail by date, then by id, so a reader can page through
 * it from the last event it read.
 */
export const AUDIT_EVENTS_ORDER_INDEX = "at_id";

/** One write of one record, in the tenant's audit trail. */
@RegisterTable(auditEventsTableName, TENANT_SCHEMA_NAME)
export class AuditEventRow extends Table {
  @Index({ group: RECORD_HISTORY_INDEX })
  @Field("string")
  declare table: string;

  @Index({ group: RECORD_HISTORY_INDEX })
  @Field("string")
  declare recordId: string;

  @Field("string") declare action: AuditAction;

  @Field("string") declare actionId?: string;

  @Field("string") declare outcome?: AuditOutcome;

  @Field("any") declare changedFields: string[];

  @Field("any") declare before?: Record<string, JsonValue>;

  @Field("any") declare after?: Record<string, JsonValue>;

  @Field("any") declare valueKinds?: Record<string, AuditValueKind>;

  @Field("any") declare recordLabel?: AuditRecordLabel;

  @Index({ group: ACTOR_HISTORY_INDEX })
  @Field("string")
  declare actorId: string;

  @Field("any") declare actor: AuditActor;

  @Field("any") declare origin: AuditOrigin;

  @Field("any") declare page?: AuditPage;

  @Index()
  @Index({ group: ACTOR_HISTORY_INDEX })
  @Index({ group: AUDIT_EVENTS_ORDER_INDEX })
  @Field("date")
  declare at: Date;

  @Index({ group: AUDIT_EVENTS_ORDER_INDEX })
  @Field("string")
  declare _id: string;
}
