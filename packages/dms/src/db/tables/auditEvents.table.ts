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
} from "@antelopejs/interface-dms/audit-trail";
import { TENANT_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import type { JsonValue } from "@antelopejs/interface-dms/json";

export const auditEventsTableName = "audit_events";

/** Serves a record's history: its table and row id, by date. */
const RECORD_HISTORY_INDEX = "table_recordId_at";
/** Serves what one actor did, by date. */
const ACTOR_HISTORY_INDEX = "actorId_at";

/** One write of one record, in the tenant's audit trail. */
@RegisterTable(auditEventsTableName, TENANT_SCHEMA_NAME)
export class AuditEventRow extends Table {
  @Field("string") declare _id: string;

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

  @Index({ group: ACTOR_HISTORY_INDEX })
  @Field("string")
  declare actorId: string;

  @Field("any") declare actor: AuditActor;

  @Field("any") declare origin: AuditOrigin;

  @Index()
  @Index({ group: RECORD_HISTORY_INDEX })
  @Index({ group: ACTOR_HISTORY_INDEX })
  @Field("date")
  declare at: Date;
}
