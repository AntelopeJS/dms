import { GetModel } from "@antelopejs/interface-database-decorators";
import type {
  AuditEvent,
  AuditEventPage,
  AuditEventQuery,
} from "@antelopejs/interface-dms/audit-trail";
import { AuditEventModel } from "../../db/models";

export async function RecordAuditEvent(event: AuditEvent): Promise<void> {
  await GetModel(AuditEventModel, event.tenantId).append(event);
}

export function ListAuditEvents(
  query: AuditEventQuery,
): Promise<AuditEventPage> {
  return GetModel(AuditEventModel, query.tenantId).page(query);
}
