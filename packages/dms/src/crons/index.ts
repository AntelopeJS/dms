import type { ScheduledTask } from "node-cron";
import { scheduleCleanupUserInvites } from "./cleanup-user-invites";
import { schedulePurgeAuditEvents } from "./purge-audit-events";
import { scheduleSweepExpiredSessions } from "./sweep-expired-sessions";
import { scheduleSweepStaleExports } from "./sweep-stale-exports";

export * from "./cleanup-user-invites";
export * from "./purge-audit-events";
export * from "./sweep-expired-sessions";
export * from "./sweep-stale-exports";

export function registerDmsCrons(): ScheduledTask[] {
  return [
    scheduleCleanupUserInvites(),
    scheduleSweepStaleExports(),
    scheduleSweepExpiredSessions(),
    schedulePurgeAuditEvents(),
  ];
}
