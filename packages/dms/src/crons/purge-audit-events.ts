import { Logging } from "@antelopejs/interface-core/logging";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { TenantModel } from "@antelopejs/interface-dms/db";
import cron, { type ScheduledTask } from "node-cron";
import { getAuditRetentionMs } from "../config";
import { AuditEventModel } from "../db/models";
import { runInBatches } from "../utils";

export const PURGE_AUDIT_EVENTS_CRON_NAME = "purge-audit-events";

const PURGE_AUDIT_EVENTS_SCHEDULE = "45 3 * * *";
const TENANT_PURGE_BATCH_SIZE = 8;

/** Deletes, in every tenant, the audit events older than the configured retention. */
export async function runPurgeAuditEvents(now = new Date()): Promise<void> {
  const threshold = new Date(now.getTime() - getAuditRetentionMs());
  const tenants = await GetModel(TenantModel).getAll();
  const tenantIds = new Set([
    DEFAULT_TENANT_ID,
    ...tenants.map((tenant) => tenant._id),
  ]);
  await runInBatches([...tenantIds], TENANT_PURGE_BATCH_SIZE, (tenantId) =>
    GetModel(AuditEventModel, tenantId).purgeBefore(threshold),
  );
}

export function schedulePurgeAuditEvents(): ScheduledTask {
  return cron.schedule(PURGE_AUDIT_EVENTS_SCHEDULE, () => {
    void runPurgeAuditEvents().catch((error: unknown) => {
      Logging.Error(`Cron '${PURGE_AUDIT_EVENTS_CRON_NAME}' failed:`, error);
    });
  });
}
