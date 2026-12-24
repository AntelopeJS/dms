import { runAsCron } from "@antelopejs/interface-dms/audit-trail";
import cron, { type ScheduledTask } from "node-cron";
import { EXPORT_TTL_MS, sweepStaleExportsAllTenants } from "../utils";
import { logCronFailure } from "./failure-log";

export const SWEEP_STALE_EXPORTS_CRON_NAME = "sweep-stale-exports";

const SWEEP_STALE_EXPORTS_SCHEDULE = "0 * * * *";

export async function runSweepStaleExports(): Promise<void> {
  await sweepStaleExportsAllTenants(EXPORT_TTL_MS);
}

export function scheduleSweepStaleExports(): ScheduledTask {
  return cron.schedule(SWEEP_STALE_EXPORTS_SCHEDULE, () => {
    void runAsCron(SWEEP_STALE_EXPORTS_CRON_NAME, runSweepStaleExports).catch(
      (error: unknown) => {
        logCronFailure(
          `Cron '${SWEEP_STALE_EXPORTS_CRON_NAME}' failed:`,
          error,
        );
      },
    );
  });
}
