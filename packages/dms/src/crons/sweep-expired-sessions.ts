import { runAsCron } from "@antelopejs/interface-dms/audit-trail";
import { Logging } from "@antelopejs/interface-core/logging";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { SessionModel } from "@antelopejs/interface-dms/auth/db";
import cron, { type ScheduledTask } from "node-cron";
import { getAuthConfig } from "../config";
import {
  AgentConnectionModel,
  MemberTokenModel,
  OAuthAuthorizationModel,
  OAuthClientModel,
} from "../db/models";

export const SWEEP_EXPIRED_SESSIONS_CRON_NAME = "sweep-expired-sessions";

const SWEEP_EXPIRED_SESSIONS_SCHEDULE = "30 3 * * *";

/**
 * How long an OAuth client stays registered with no authorization or refresh:
 * past any connection it opened, which expires after 30 idle days.
 */
const OAUTH_CLIENT_IDLE_MS = 90 * 24 * 60 * 60 * 1000;

/**
 * Deletes the sessions idle for longer than a refresh token lives, the
 * member tokens, agent connections and OAuth authorization requests that
 * expired, and the OAuth clients nobody used for 90 days.
 */
export async function runSweepExpiredSessions(now = new Date()): Promise<void> {
  const threshold = new Date(
    now.getTime() - getAuthConfig().refreshTokenLifetime,
  );
  await GetModel(SessionModel).deleteInactiveSince(threshold);
  await GetModel(MemberTokenModel).deleteExpiredBefore(now);
  await GetModel(AgentConnectionModel).deleteExpiredBefore(now);
  await GetModel(OAuthAuthorizationModel).deleteExpiredBefore(now);
  await GetModel(OAuthClientModel).deleteIdleSince(
    new Date(now.getTime() - OAUTH_CLIENT_IDLE_MS),
  );
}

export function scheduleSweepExpiredSessions(): ScheduledTask {
  return cron.schedule(SWEEP_EXPIRED_SESSIONS_SCHEDULE, () => {
    void runAsCron(
      SWEEP_EXPIRED_SESSIONS_CRON_NAME,
      runSweepExpiredSessions,
    ).catch((error: unknown) => {
      Logging.Error(
        `Cron '${SWEEP_EXPIRED_SESSIONS_CRON_NAME}' failed:`,
        error,
      );
    });
  });
}
