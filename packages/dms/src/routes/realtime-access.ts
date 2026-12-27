import { GetModel } from "@antelopejs/interface-database-decorators";
import { type User, UserModel } from "@antelopejs/interface-dms/auth/db";
import { RoleModel, TenantMemberModel } from "@antelopejs/interface-dms/db";
import { fireAndForget } from "@antelopejs/interface-dms/utils/fire-and-forget";
import {
  belongsToTenant,
  loadTokenSession,
} from "../implementations/dms-auth/services";
import { userCanAccessPage } from "../implementations/dms/page";
import {
  buildSignInTopic,
  getConnectionInfo,
  getConnectionSessionIds,
  getSessionInfo,
  type SessionInfo,
  subscribeRealtime,
  type Unsubscribe,
} from "../realtime";

/**
 * How often an open stream is checked again without being told to: a change
 * nothing announces, such as a row deleted by a script, ends it by then.
 */
const ACCESS_CHECK_INTERVAL_MS = 60_000;

/** The account as stored now, while the sign-in session is one of its own. */
async function signedInUser(
  userId: string,
  signInSessionId: string,
): Promise<User | undefined> {
  const [user, signIn] = await Promise.all([
    GetModel(UserModel).get(userId),
    loadTokenSession(signInSessionId),
  ]);
  return signIn?.userId === userId ? user : undefined;
}

async function mayKeepSession(
  { tenantId, pageId }: SessionInfo,
  user: User,
): Promise<boolean> {
  if (!tenantId) return true;
  if (!(await belongsToTenant(user, tenantId))) return false;
  if (!pageId) return true;
  return userCanAccessPage(
    user,
    pageId,
    GetModel(TenantMemberModel, tenantId),
    GetModel(RoleModel, tenantId),
    tenantId,
  );
}

/**
 * Ends the tab's session once its user signed out, left its workspace or lost
 * the page it follows. The tab then opens another one, with what it may still
 * read.
 */
export async function endSessionWithoutAccess(
  sessionId: string,
): Promise<void> {
  const info = getSessionInfo(sessionId);
  if (!info?.user || !info.signInSessionId) return;
  const user = await signedInUser(info.user._id, info.signInSessionId);
  if (user && (await mayKeepSession(info, user))) return;
  if (getSessionInfo(sessionId) === info) await info.close();
}

async function endStreamWithoutAccess(connectionId: string): Promise<void> {
  const connection = getConnectionInfo(connectionId);
  if (!connection?.signInSessionId) return;
  const { userId, signInSessionId } = connection;
  if (!(await signedInUser(userId, signInSessionId))) {
    await connection.close();
    return;
  }
  await Promise.all(
    getConnectionSessionIds(connectionId).map(endSessionWithoutAccess),
  );
}

/**
 * Checks what the stream was opened with for as long as it stays open: now,
 * each time sign-in sessions of its user end, and every minute.
 *
 * @returns Stops the checks
 */
export function watchStreamAccess(
  connectionId: string,
  userId: string,
): Unsubscribe {
  const check = () =>
    fireAndForget(
      endStreamWithoutAccess(connectionId),
      "realtime access check",
    );
  const unsubscribe = subscribeRealtime(buildSignInTopic(userId), check);
  const timer = setInterval(check, ACCESS_CHECK_INTERVAL_MS);
  timer.unref();
  check();
  return () => {
    unsubscribe();
    clearInterval(timer);
  };
}
