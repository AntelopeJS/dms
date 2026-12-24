import {
  EventField,
  Filterable,
  RegisterEventRollup,
  RegisterEventStream,
  TimeField,
  WorkspaceEvent,
} from "@antelopejs/interface-event-store";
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
import { getAuditRetentionDays } from "../../config";

export const auditEventsTableName = "audit_events";

const auditRetention = () => ({ days: getAuditRetentionDays() });

/**
 * One write of one record, in the tenant's audit trail. The rows written before
 * the event store are events of this stream, so a field keeps the name and the
 * type of its column. The index serves a record's history, newest first.
 */
@RegisterEventStream(auditEventsTableName, {
  retention: auditRetention,
  storedIn: { schema: TENANT_SCHEMA_NAME },
  indexes: [["table", "recordId", "at"]],
})
export class AuditEventRow extends WorkspaceEvent {
  @Filterable()
  @EventField("string")
  declare table: string;

  @Filterable()
  @EventField("string")
  declare recordId: string;

  @Filterable()
  @EventField("string")
  declare action: AuditAction;

  @EventField("string") declare actionId?: string;

  @EventField("string") declare outcome?: AuditOutcome;

  @EventField("json") declare changedFields: string[];

  @EventField("json") declare before?: Record<string, JsonValue>;

  @EventField("json") declare after?: Record<string, JsonValue>;

  @EventField("json") declare valueKinds?: Record<string, AuditValueKind>;

  @EventField("json") declare recordLabel?: AuditRecordLabel;

  @Filterable()
  @EventField("string")
  declare actorId: string;

  @Filterable()
  @EventField("json")
  declare actor: AuditActor;

  @Filterable()
  @EventField("json")
  declare origin: AuditOrigin;

  @EventField("json") declare page?: AuditPage;

  @TimeField() declare at: Date;
}

export const AuditActorDays = RegisterEventRollup(
  AuditEventRow,
  "audit_actor_days",
  {
    every: "day",
    groupBy: { actorId: "actorId", name: "actor.name" },
    figures: { events: "count" },
    retention: auditRetention,
  },
);
