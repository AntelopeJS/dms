import type {
  AuditEvent,
  AuditSource,
  AuditEventPage,
  AuditEventQuery,
} from "@antelopejs/interface-dms/audit-trail";
import { automationAuditPrincipal } from "@antelopejs/interface-dms/internal/audit-principal";
import {
  currentProcedureOrigin,
  getAutomationInterface,
} from "../../automation/automation-interface";
import { AuditEventModel } from "../../db/models";

export async function CurrentAutomationStepSource(): Promise<
  AuditSource | undefined
> {
  await getAutomationInterface();
  const step = currentProcedureOrigin();
  return step && automationAuditPrincipal(step).auditSource();
}

export async function RecordAuditEvent(event: AuditEvent): Promise<void> {
  await new AuditEventModel(event.tenantId).append(event);
}

export async function RecordAuditEvents(events: AuditEvent[]): Promise<void> {
  const byTenant = Map.groupBy(events, (event) => event.tenantId);
  await Promise.all(
    [...byTenant].map(([tenantId, tenantEvents]) =>
      new AuditEventModel(tenantId).appendAll(tenantEvents),
    ),
  );
}

export function ListAuditEvents(
  query: AuditEventQuery,
): Promise<AuditEventPage> {
  return new AuditEventModel(query.tenantId).page(query);
}
