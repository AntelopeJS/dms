import { Logging } from "@antelopejs/interface-core/logging";
import cron, { type ScheduledTask } from "node-cron";
import { getAuditRetentionMs } from "../config";
import { forEachAuditTrail } from "../db";

export const PURGE_AUDIT_EVENTS_CRON_NAME = "purge-audit-events";

const PURGE_AUDIT_EVENTS_SCHEDULE = "45 3 * * *";

/** Deletes, in every tenant, the audit events older than the configured retention. */
export async function runPurgeAuditEvents(now = new Date()): Promise<void> {
  const threshold = new Date(now.getTime() - getAuditRetentionMs());
  await forEachAuditTrail((trail) => trail.purgeBefore(threshold));
}

export function schedulePurgeAuditEvents(): ScheduledTask {
  return cron.schedule(PURGE_AUDIT_EVENTS_SCHEDULE, () => {
    void runPurgeAuditEvents().catch((error: unknown) => {
      Logging.Error(`Cron '${PURGE_AUDIT_EVENTS_CRON_NAME}' failed:`, error);
    });
  });
}
