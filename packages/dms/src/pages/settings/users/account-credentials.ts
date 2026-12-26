import { assert } from "@antelopejs/interface-api-util";
import type {
  SessionModel,
  User,
  UserModel,
} from "@antelopejs/interface-dms/auth/db";
import {
  generateAuthKey,
  NO_PASSWORD_RESET,
  notifyPasswordChanged,
  type UserChanges,
  writeUser,
} from "../../../utils";
import { generateSessionHandoffToken } from "../../../implementations/dms-auth/services";
import { revokeAgentAccess } from "../../../hooks";
import { announceSignInsEnded } from "../../../realtime";
import { SESSION_HANDOFF_ENDPOINT } from "../../../config/session-handoff";
import { securitySchema } from "../../../validation";
import { assertCurrentPasswordIfSet, hasPassword } from "./current-password";
import { findPendingEmail } from "./email-change";
import {
  formatSession,
  type SessionClaims,
  type SessionResponse,
} from "./profile-helpers";
import {
  getTwoFactorStatus,
  type TwoFactorStatus,
} from "./two-factor-operations";
import { fireAndForget } from "@antelopejs/interface-dms/utils/fire-and-forget";
import type { Tone } from "@antelopejs/interface-dms/base/types/tone";
import {
  type SecurityAttention,
  securityAttention,
  securityAttentionBadge,
  securityAttentionTones,
} from "./security-attention";

const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;

/** Everything the Security page status strip summarises. */
export interface SecurityOverview {
  email: string;
  /** The address a sign-in email change waits on, until its code is entered. */
  pendingEmail: string | null;
  isValidated: boolean;
  hasPassword: boolean;
  passwordChangedAt: Date | null;
  accountCreatedAt: Date;
  twoFactor: TwoFactorStatus;
  activeSessions: number;
  /** What needs the user's attention, most important first. */
  attention: SecurityAttention[];
  /**
   * The tone the Security page's navigation badge takes, the strongest of
   * `attention`; null when nothing needs attention.
   */
  attentionTone: Tone | null;
  /** The tone of each item of `attention`. */
  attentionTones: Partial<Record<SecurityAttention, Tone>>;
}

/** The body the frontend server posts to `endpoint` to reopen the session. */
export interface SessionHandoffPayload {
  token: string;
}

/**
 * How the caller's device stays signed in once its tokens were invalidated:
 * the frontend server trades `payload` at `endpoint` for a new token pair
 * (`/auth/establish`).
 */
export interface SessionHandoff {
  endpoint: string;
  payload: SessionHandoffPayload;
}

export interface PasswordChangeResult {
  success: true;
  passwordChangedAt: Date;
  signedOutSessions: number;
  sessionHandoff?: SessionHandoff;
}

export interface SessionsRevokedResult {
  success: true;
  count: number;
  sessionHandoff?: SessionHandoff;
}

export interface SessionContext {
  sessionModel: SessionModel;
  /** The caller's session, as its verified token names it. */
  session: SessionClaims;
}

export interface PasswordChangeContext extends SessionContext {
  userModel: UserModel;
}

/**
 * @param user The signed-in user
 * @param sessions Session model and the caller's session
 * @returns Sessions, the current one first, then the most recently active
 */
export async function listSessions(
  user: User,
  { sessionModel, session: { sessionId: currentSessionId } }: SessionContext,
): Promise<SessionResponse[]> {
  const sessions = await sessionModel.getByUserId(user._id);
  return sessions
    .map((session) => formatSession(session, currentSessionId))
    .sort(
      (a, b) =>
        Number(b.isCurrent) - Number(a.isCurrent) ||
        new Date(b.lastActiveAt).getTime() - new Date(a.lastActiveAt).getTime(),
    );
}

/**
 * @param user The signed-in user
 * @param id Session to sign out
 * @param sessionModel Model the session is deleted from
 */
export async function revokeSession(
  user: User,
  id: string,
  sessionModel: SessionModel,
): Promise<SessionsRevokedResult> {
  const session = await sessionModel.get(id);
  assert(session, HTTP_NOT_FOUND, "error.session_not_found");
  assert(
    session.userId === String(user._id),
    HTTP_FORBIDDEN,
    "error.unauthorized",
  );
  await sessionModel.delete(id);
  announceSignInsEnded(user._id);
  return { success: true, count: 1 };
}

/**
 * Signs out every session, this one included, rotates the auth key so tokens
 * already issued stop verifying, and ends the account's agent connections.
 *
 * @param changes What else to write on the account, in the same write
 */
export async function revokeAllSessions(
  user: User,
  sessionModel: SessionModel,
  userModel: UserModel,
  changes: UserChanges = {},
): Promise<SessionsRevokedResult> {
  await writeUser(userModel, user, {
    ...changes,
    authKey: generateAuthKey(),
  });
  const sessions = await sessionModel.getByUserId(user._id);
  await sessionModel.deleteByUserId(user._id);
  announceSignInsEnded(user._id);
  await revokeAgentAccess(user._id);
  return { success: true, count: sessions.length };
}

async function deleteOtherSessions(
  user: User,
  sessionModel: SessionModel,
  currentSessionId: string | undefined,
): Promise<number> {
  const others = (await sessionModel.getByUserId(user._id)).filter(
    (session) => session._id !== currentSessionId,
  );
  for (const session of others) await sessionModel.delete(session._id);
  announceSignInsEnded(user._id);
  return others.length;
}

async function handOffCurrentSession(
  user: User,
  { sessionModel, session }: SessionContext,
): Promise<SessionHandoff | undefined> {
  const { sessionId, tenantId } = session;
  if (!sessionId || !tenantId) return undefined;
  const token = generateSessionHandoffToken(user, tenantId, sessionId);
  await sessionModel.replaceRefreshToken(sessionId, token);
  return { endpoint: SESSION_HANDOFF_ENDPOINT, payload: { token } };
}

/**
 * Signs out every session but the caller's: rotates the auth key, so every
 * token issued so far stops verifying, deletes the other sessions, ends the
 * account's agent connections, and hands the caller's session a way back in
 * (`sessionHandoff`).
 *
 * @param user The signed-in user
 * @param context User model, session model and the caller's session
 * @param changes What else to write on the account, in the same write
 */
export async function revokeOtherSessions(
  user: User,
  context: PasswordChangeContext,
  changes: UserChanges = {},
): Promise<SessionsRevokedResult> {
  await writeUser(context.userModel, user, {
    ...changes,
    authKey: generateAuthKey(),
  });
  const count = await deleteOtherSessions(
    user,
    context.sessionModel,
    context.session.sessionId,
  );
  await revokeAgentAccess(user._id);
  const sessionHandoff = await handOffCurrentSession(user, context);
  return { success: true, count, sessionHandoff };
}

/**
 * Changes the password once the current one is proven and signs out every
 * other session (see {@link revokeOtherSessions}). A reset code sent earlier
 * stops working.
 *
 * @param user The signed-in user
 * @param body `{ currentPassword, password }`
 * @param context User model and the session context
 */
export async function changePassword(
  user: User,
  body: ReturnType<typeof securitySchema.changePassword.parse>,
  context: PasswordChangeContext,
): Promise<PasswordChangeResult> {
  const { currentPassword, password } = body;
  await assertCurrentPasswordIfSet(context.userModel, user, currentPassword);
  const passwordChangedAt = new Date();
  const revoked = await revokeOtherSessions(user, context, {
    password,
    passwordChangedAt,
    ...NO_PASSWORD_RESET,
  });
  fireAndForget(
    notifyPasswordChanged(user._id),
    "password change notification",
  );
  return {
    success: true,
    passwordChangedAt,
    signedOutSessions: revoked.count,
    sessionHandoff: revoked.sessionHandoff,
  };
}

/**
 * @param user The signed-in user
 * @param sessionModel Model the active sessions are counted in
 * @returns The Security page status summary
 */
export async function getSecurityOverview(
  user: User,
  sessionModel: SessionModel,
): Promise<SecurityOverview> {
  const [sessions, pendingEmail, isPasswordSet] = await Promise.all([
    sessionModel.getByUserId(user._id),
    findPendingEmail(user._id),
    hasPassword(user),
  ]);
  const twoFactor = getTwoFactorStatus(user);
  return {
    email: user.email,
    pendingEmail,
    isValidated: !!user.isValidated,
    hasPassword: isPasswordSet,
    passwordChangedAt: user.passwordChangedAt ?? null,
    accountCreatedAt: user.createdAt,
    twoFactor,
    activeSessions: sessions.length,
    attention: securityAttention(twoFactor),
    attentionTone: securityAttentionBadge(twoFactor).tone ?? null,
    attentionTones: securityAttentionTones(twoFactor),
  };
}
