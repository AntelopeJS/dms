import { GetModel } from "@antelopejs/interface-database-decorators";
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
  await GetModel(AuditEventModel, event.tenantId).append(event);
}

export async function RecordAuditEvents(events: AuditEvent[]): Promise<void> {
  const byTenant = new Map<string, AuditEvent[]>();
  for (const event of events) {
    const tenantEvents = byTenant.get(event.tenantId) ?? [];
    tenantEvents.push(event);
    byTenant.set(event.tenantId, tenantEvents);
  }
  await Promise.all(
    [...byTenant].map(([tenantId, tenantEvents]) =>
      GetModel(AuditEventModel, tenantId).appendAll(tenantEvents),
    ),
  );
}

export function ListAuditEvents(
  query: AuditEventQuery,
): Promise<AuditEventPage> {
  return GetModel(AuditEventModel, query.tenantId).page(query);
}
