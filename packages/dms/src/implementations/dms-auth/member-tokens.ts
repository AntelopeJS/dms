import { createHash, randomBytes, randomUUID } from "node:crypto";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { z } from "zod";
import type {
  IssuedMemberToken,
  MemberTokenGrant,
  MemberTokenScope,
  RequestAuthenticator,
  RequestPrincipal,
} from "@antelopejs/interface-dms/auth";
import { type User, UserModel } from "@antelopejs/interface-dms/auth/db";
import { TenantMemberModel } from "@antelopejs/interface-dms/db";
import { isString } from "@antelopejs/interface-dms/utils/internal/type-check";
import { AgentConnectionModel, MemberTokenModel } from "../../db/models";
import type { AgentConnection, MemberToken } from "../../db/tables";
import { readBeforeDeadline } from "./database-deadline";
import { assertTokenSessionAlive, loadTokenSession } from "./token-session";

/** What every member token starts with, so a verifier can claim it before reading it. */
const MEMBER_TOKEN_PREFIX = "dmsm_";

const SECRET_BYTES = 32;
const SECRET_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const UNKNOWN_USER_ERROR = "The member token's user does not exist";
const FOREIGN_SESSION_ERROR = "The sign-in session does not belong to the user";
const NOT_A_MEMBER_ERROR = "The user is not a member of the tenant";
const INVALID_TOKEN_ERROR = "Invalid member token";
const MAX_CLIENT_LENGTH = 120;
/** The longest a member token may live. */
export const MEMBER_TOKEN_MAX_TTL_MS = 365 * 24 * 60 * 60 * 1000;

const GrantLimitsSchema = z.object({
  ttlMs: z.number().positive().max(MEMBER_TOKEN_MAX_TTL_MS),
  tenantId: z.string().trim().min(1),
  scope: z.enum(["read", "read-write"] satisfies MemberTokenScope[]),
  sessionId: z.string().trim().min(1),
  client: z.string().trim().min(1).max(MAX_CLIENT_LENGTH).optional(),
});

/**
 * What a member token lives with: the member's sign-in session, or the agent
 * connection the member approved through OAuth.
 */
export type MemberTokenBinding =
  | { kind: "session"; sessionId: string }
  | { kind: "connection"; connectionId: string };

/** A verified member token: who it acts as, where, how far, and what it lives with. */
export interface MemberPrincipal extends RequestPrincipal {
  scope: MemberTokenScope;
  binding: MemberTokenBinding;
  /** The token's public id, when it was issued with one. */
  tokenId?: string;
  /** The agent's client the token was issued to. */
  client?: string;
}

export function hashOf(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function isWellFormed(token: string): boolean {
  return (
    token.startsWith(MEMBER_TOKEN_PREFIX) &&
    SECRET_PATTERN.test(token.slice(MEMBER_TOKEN_PREFIX.length))
  );
}

function holdsSession(
  sessionId: string,
  session: Awaited<ReturnType<typeof loadTokenSession>>,
  user: User,
): boolean {
  try {
    assertTokenSessionAlive(sessionId, session, user);
    return true;
  } catch {
    return false;
  }
}

/**
 * Whether `user` may act in `tenantId`, as a refresh token's renewal decides:
 * a platform owner in every tenant, anyone else only where they are a member.
 */
export async function belongsToTenant(
  user: User,
  tenantId: string,
): Promise<boolean> {
  if (user.owner === true) return true;
  const member = await GetModel(TenantMemberModel, tenantId).getByUser(
    user._id,
  );
  return member !== undefined;
}

/**
 * Refuses a grant no token may be issued for: a lifetime that is not a
 * positive number of milliseconds up to {@link MEMBER_TOKEN_MAX_TTL_MS}, no
 * tenant, an unknown scope, or no sign-in session to bind it to.
 *
 * @throws Error naming each field the grant gets wrong
 */
function assertGrantValid(grant: MemberTokenGrant): void {
  const parsed = GrantLimitsSchema.safeParse(grant);
  if (parsed.success) return;
  const issues = parsed.error.issues.map(
    (issue) => `${issue.path.join(".")}: ${issue.message}`,
  );
  throw new Error(`Invalid member token grant: ${issues.join("; ")}`);
}

/**
 * Issues a member token for `grant`. A database failure propagates as it is.
 *
 * @throws Error when the grant is invalid, its user does not exist or is not
 * a member of its tenant, or the session it names does not belong to that user
 */
export async function issueMemberToken(
  grant: MemberTokenGrant,
): Promise<IssuedMemberToken> {
  assertGrantValid(grant);
  const user = await GetModel(UserModel).get(grant.userId);
  if (!user) throw new Error(UNKNOWN_USER_ERROR);
  if (!(await belongsToTenant(user, grant.tenantId))) {
    throw new Error(NOT_A_MEMBER_ERROR);
  }
  const session = await loadTokenSession(grant.sessionId);
  if (!holdsSession(grant.sessionId, session, user)) {
    throw new Error(FOREIGN_SESSION_ERROR);
  }
  const tokens = GetModel(MemberTokenModel);
  const now = new Date();
  const token = `${MEMBER_TOKEN_PREFIX}${randomBytes(SECRET_BYTES).toString("base64url")}`;
  const expiresAt = new Date(now.getTime() + grant.ttlMs);
  const tokenId = randomUUID();
  const record: Partial<MemberToken> = {
    _id: hashOf(token),
    userId: grant.userId,
    tenantId: grant.tenantId,
    scope: grant.scope,
    expiresAt,
    sessionId: grant.sessionId,
    createdAt: now,
    tokenId,
  };
  if (grant.client !== undefined) record.client = grant.client.trim();
  await tokens.insert(record);
  return { token, expiresAt, id: tokenId };
}

/**
 * Issues an access token of the agent connection: a member token bound to the
 * connection instead of a sign-in session, living `ttlMs`. The caller has
 * checked the connection and the membership.
 */
export async function issueConnectionMemberToken(
  connection: Pick<
    AgentConnection,
    "_id" | "userId" | "tenantId" | "scope" | "clientName"
  >,
  ttlMs: number,
  now = new Date(),
): Promise<IssuedMemberToken> {
  const token = `${MEMBER_TOKEN_PREFIX}${randomBytes(SECRET_BYTES).toString("base64url")}`;
  const expiresAt = new Date(now.getTime() + ttlMs);
  const record: Partial<MemberToken> = {
    _id: hashOf(token),
    userId: connection.userId,
    tenantId: connection.tenantId,
    scope: connection.scope,
    expiresAt,
    connectionId: connection._id,
    createdAt: now,
    tokenId: randomUUID(),
    client: connection.clientName.slice(0, MAX_CLIENT_LENGTH),
  };
  await GetModel(MemberTokenModel).insert(record);
  return { token, expiresAt, id: record.tokenId };
}

/**
 * Revokes one member token that `ownedBy` accepts, and reports whether it
 * named one: the OAuth revocation endpoint revokes only what the client holds.
 */
export async function revokeMemberTokenIf(
  token: string,
  ownedBy: (record: MemberToken) => Promise<boolean>,
): Promise<boolean> {
  if (!isWellFormed(token)) return false;
  const tokens = GetModel(MemberTokenModel);
  const record = await tokens.get(hashOf(token));
  if (!record || !(await ownedBy(record))) return false;
  await tokens.delete(record._id);
  return true;
}

export async function revokeMemberToken(token: string): Promise<void> {
  if (!isWellFormed(token)) return;
  await GetModel(MemberTokenModel).delete(hashOf(token));
}

/**
 * Verifies a member token and reloads its user: refused when it is unknown,
 * revoked, expired, bound to neither a sign-in session nor an agent
 * connection, its user is gone or no longer a member of its tenant, or its
 * session has ended or its connection was revoked or expired. Each database
 * read waits as the auth's own reads do.
 *
 * @throws Error for any token that does not hold
 * @throws DatabaseUnavailable when the database cannot be read to verify it
 */
export async function verifyMemberToken(
  token: string,
  now = new Date(),
): Promise<MemberPrincipal> {
  if (!isWellFormed(token)) throw new Error(INVALID_TOKEN_ERROR);
  const record = await readBeforeDeadline(() =>
    GetModel(MemberTokenModel).get(hashOf(token)),
  );
  if (!record) throw new Error(INVALID_TOKEN_ERROR);
  if (record.expiresAt.getTime() <= now.getTime()) {
    throw new Error(INVALID_TOKEN_ERROR);
  }
  const user = await readBeforeDeadline(() =>
    GetModel(UserModel).get(record.userId),
  );
  if (!user) throw new Error(INVALID_TOKEN_ERROR);
  const { tenantId } = record;
  const binding = await readBeforeDeadline(() =>
    liveBinding(record, user, now),
  );
  if (binding === undefined) throw new Error(INVALID_TOKEN_ERROR);
  if (!(await readBeforeDeadline(() => belongsToTenant(user, tenantId)))) {
    throw new Error(INVALID_TOKEN_ERROR);
  }
  const principal: MemberPrincipal = {
    user,
    tenantId,
    scope: record.scope,
    binding,
  };
  if (record.tokenId !== undefined) principal.tokenId = record.tokenId;
  if (record.client !== undefined) principal.client = record.client;
  return principal;
}

/**
 * What the token lives with, while it still does: its sign-in session, or its
 * agent connection, for the same user and tenant and not expired.
 */
async function liveBinding(
  record: MemberToken,
  user: User,
  now: Date,
): Promise<MemberTokenBinding | undefined> {
  const { sessionId, connectionId } = record;
  if (isString(sessionId)) {
    const session = await loadTokenSession(sessionId);
    return holdsSession(sessionId, session, user)
      ? { kind: "session", sessionId }
      : undefined;
  }
  if (!isString(connectionId)) return undefined;
  const connection = await GetModel(AgentConnectionModel).get(connectionId);
  return isLiveConnection(connection, record, now)
    ? { kind: "connection", connectionId }
    : undefined;
}

/** Whether `connection` exists, has not expired, and is the one of the same user and tenant as `owner`. */
export function isLiveConnection(
  connection: AgentConnection | undefined,
  owner: Pick<AgentConnection, "userId" | "tenantId">,
  now: Date,
): connection is AgentConnection {
  return (
    connection !== undefined &&
    connection.userId === owner.userId &&
    connection.tenantId === owner.tenantId &&
    connection.expiresAt.getTime() > now.getTime()
  );
}

export interface MemberTokenAuthenticator extends RequestAuthenticator {
  authenticate(token: string): Promise<MemberPrincipal>;
}

/** Member tokens as a request authenticator: it claims every `dmsm_` bearer, well-formed or not. */
export const memberTokenAuthenticator: MemberTokenAuthenticator = {
  recognizes: (token) => token.startsWith(MEMBER_TOKEN_PREFIX),
  authenticate: (token) => verifyMemberToken(token),
};
