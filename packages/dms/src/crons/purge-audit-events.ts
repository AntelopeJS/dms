import { runAsCron } from "@antelopejs/interface-dms/audit-trail";
import { Logging } from "@antelopejs/interface-core/logging";
import { GetModel } from "@antelopejs/interface-database-decorators";
import cron, { type ScheduledTask } from "node-cron";
import { getAuditRetentionMs } from "../config";
import {
  AuditEventModel,
  forEachTenantId,
  McpActionProposalModel,
  PROPOSAL_UNDO_WINDOW_MS,
} from "../db";

export const PURGE_AUDIT_EVENTS_CRON_NAME = "purge-audit-events";

const PURGE_AUDIT_EVENTS_SCHEDULE = "45 3 * * *";

/**
 * Deletes, in every tenant, the audit events older than the configured
 * retention, and the agent action proposals that expired more than
 * {@link PROPOSAL_UNDO_WINDOW_MS} ago, past their undo.
 */
export async function runPurgeAuditEvents(now = new Date()): Promise<void> {
  const threshold = new Date(now.getTime() - getAuditRetentionMs());
  const proposalThreshold = new Date(now.getTime() - PROPOSAL_UNDO_WINDOW_MS);
  await forEachTenantId(async (tenantId) => {
    await GetModel(AuditEventModel, tenantId).purgeBefore(threshold);
    await GetModel(McpActionProposalModel, tenantId).deleteExpiredBefore(
      proposalThreshold,
    );
  });
}

export function schedulePurgeAuditEvents(): ScheduledTask {
  return cron.schedule(PURGE_AUDIT_EVENTS_SCHEDULE, () => {
    void runAsCron(PURGE_AUDIT_EVENTS_CRON_NAME, runPurgeAuditEvents).catch(
      (error: unknown) => {
        Logging.Error(`Cron '${PURGE_AUDIT_EVENTS_CRON_NAME}' failed:`, error);
      },
    );
  });
}
