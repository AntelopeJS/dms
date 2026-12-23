import { runAsCron } from "@antelopejs/interface-dms/audit-trail";
import { Logging } from "@antelopejs/interface-core/logging";
import { CROSS_INSTANCE } from "@antelopejs/interface-database";
import { GetModel } from "@antelopejs/interface-database-decorators";
import cron, { type ScheduledTask } from "node-cron";
import { McpActionProposalModel, PROPOSAL_UNDO_WINDOW_MS } from "../db";

export const PURGE_EXPIRED_PROPOSALS_CRON_NAME = "purge-expired-proposals";

const PURGE_EXPIRED_PROPOSALS_SCHEDULE = "45 3 * * *";

/**
 * Deletes, in every tenant, the agent action proposals that expired more than
 * {@link PROPOSAL_UNDO_WINDOW_MS} ago, past their undo.
 */
export async function runPurgeExpiredProposals(
  now = new Date(),
): Promise<void> {
  const threshold = new Date(now.getTime() - PROPOSAL_UNDO_WINDOW_MS);
  await GetModel(McpActionProposalModel, CROSS_INSTANCE).deleteExpiredBefore(
    threshold,
  );
}

export function schedulePurgeExpiredProposals(): ScheduledTask {
  return cron.schedule(PURGE_EXPIRED_PROPOSALS_SCHEDULE, () => {
    void runAsCron(
      PURGE_EXPIRED_PROPOSALS_CRON_NAME,
      runPurgeExpiredProposals,
    ).catch((error: unknown) => {
      Logging.Error(
        `Cron '${PURGE_EXPIRED_PROPOSALS_CRON_NAME}' failed:`,
        error,
      );
    });
  });
}
