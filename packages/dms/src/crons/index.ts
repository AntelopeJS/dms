import type { ScheduledTask } from "node-cron";
import { scheduleCleanupUserInvites } from "./cleanup-user-invites";
import { schedulePurgeExpiredProposals } from "./purge-expired-proposals";
import { scheduleSweepExpiredProposals } from "./sweep-expired-proposals";
import { scheduleSweepExpiredSessions } from "./sweep-expired-sessions";
import { scheduleSweepStaleExports } from "./sweep-stale-exports";

export * from "./cleanup-user-invites";
export * from "./failure-log";
export * from "./purge-expired-proposals";
export * from "./sweep-expired-proposals";
export * from "./sweep-expired-sessions";
export * from "./sweep-stale-exports";

export function registerDmsCrons(): ScheduledTask[] {
  return [
    scheduleCleanupUserInvites(),
    scheduleSweepStaleExports(),
    scheduleSweepExpiredSessions(),
    schedulePurgeExpiredProposals(),
    scheduleSweepExpiredProposals(),
  ];
}
