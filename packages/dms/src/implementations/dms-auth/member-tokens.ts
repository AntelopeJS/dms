import { createHash, randomBytes } from "node:crypto";
import { GetModel } from "@antelopejs/interface-database-decorators";
import type {
  IssuedMemberToken,
  MemberTokenGrant,
  MemberTokenScope,
  RequestAuthenticator,
  RequestPrincipal,
} from "@antelopejs/interface-dms/auth";
import { type User, UserModel } from "@antelopejs/interface-dms/auth/db";
import { MemberTokenModel } from "../../db/models";
import type { MemberToken } from "../../db/tables";
import { assertTokenSessionAlive, loadTokenSession } from "./token-session";

/** What every member token starts with, so a verifier can claim it before reading it. */
export const MEMBER_TOKEN_PREFIX = "dmsm_";

const SECRET_BYTES = 32;
const SECRET_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const UNKNOWN_USER_ERROR = "The member token's user does not exist";
const FOREIGN_SESSION_ERROR = "The sign-in session does not belong to the user";
const INVALID_TOKEN_ERROR = "Invalid member token";

/** A verified member token: who it acts as, where, how far, and the session it lives with. */
export interface MemberPrincipal extends RequestPrincipal {
  scope: MemberTokenScope;
  sessionId?: string;
}

function hashOf(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function isWellFormed(token: string): boolean {
  return (
    token.startsWith(MEMBER_TOKEN_PREFIX) &&
    SECRET_PATTERN.test(token.slice(MEMBER_TOKEN_PREFIX.length))
  );
}

async function sessionHolder(sessionId: string, user: User): Promise<void> {
  assertTokenSessionAlive(sessionId, await loadTokenSession(sessionId), user);
}

export async function issueMemberToken(
  grant: MemberTokenGrant,
): Promise<IssuedMemberToken> {
  const user = await GetModel(UserModel).get(grant.userId);
  if (!user) throw new Error(UNKNOWN_USER_ERROR);
  if (grant.sessionId !== undefined) {
    try {
      await sessionHolder(grant.sessionId, user);
    } catch {
      throw new Error(FOREIGN_SESSION_ERROR);
    }
  }
  const tokens = GetModel(MemberTokenModel);
  const now = new Date();
  await tokens.deleteExpiredBefore(now);
  const token = `${MEMBER_TOKEN_PREFIX}${randomBytes(SECRET_BYTES).toString("base64url")}`;
  const expiresAt = new Date(now.getTime() + grant.ttlMs);
  const record: Partial<MemberToken> = {
    _id: hashOf(token),
    userId: grant.userId,
    tenantId: grant.tenantId,
    scope: grant.scope,
    expiresAt,
    createdAt: now,
  };
  if (grant.sessionId !== undefined) record.sessionId = grant.sessionId;
  await tokens.insert(record);
  return { token, expiresAt };
}

export async function revokeMemberToken(token: string): Promise<void> {
  if (!isWellFormed(token)) return;
  await GetModel(MemberTokenModel).delete(hashOf(token));
}

/**
 * Verifies a member token and reloads its user: refused when it is unknown,
 * revoked, expired, its user is gone, or the sign-in session it is bound to
 * has ended.
 *
 * @throws Error for any token that does not hold
 */
export async function verifyMemberToken(
  token: string,
  now = new Date(),
): Promise<MemberPrincipal> {
  if (!isWellFormed(token)) throw new Error(INVALID_TOKEN_ERROR);
  const tokens = GetModel(MemberTokenModel);
  const record = await tokens.get(hashOf(token));
  if (!record) throw new Error(INVALID_TOKEN_ERROR);
  if (record.expiresAt.getTime() <= now.getTime()) {
    await tokens.delete(record._id);
    throw new Error(INVALID_TOKEN_ERROR);
  }
  const user = await GetModel(UserModel).get(record.userId);
  if (!user) throw new Error(INVALID_TOKEN_ERROR);
  if (record.sessionId !== undefined) {
    try {
      await sessionHolder(record.sessionId, user);
    } catch {
      throw new Error(INVALID_TOKEN_ERROR);
    }
  }
  const principal: MemberPrincipal = {
    user,
    tenantId: record.tenantId,
    scope: record.scope,
  };
  if (record.sessionId !== undefined) principal.sessionId = record.sessionId;
  return principal;
}

export interface MemberTokenAuthenticator extends RequestAuthenticator {
  authenticate(token: string): Promise<MemberPrincipal>;
}

/** Member tokens as a request authenticator: it claims every `dmsm_` bearer, well-formed or not. */
export const memberTokenAuthenticator: MemberTokenAuthenticator = {
  recognizes: (token) => token.startsWith(MEMBER_TOKEN_PREFIX),
  authenticate: (token) => verifyMemberToken(token),
};
