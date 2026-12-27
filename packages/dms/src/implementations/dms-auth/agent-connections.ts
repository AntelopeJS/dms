import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Logging } from "@antelopejs/interface-core/logging";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { AI_ACT_PERMISSION_ID } from "@antelopejs/interface-dms/ai";
import { aiConfig } from "../../config";
import type { MemberTokenScope } from "@antelopejs/interface-dms/auth";
import { type User, UserModel } from "@antelopejs/interface-dms/auth/db";
import { RoleModel, TenantMemberModel } from "@antelopejs/interface-dms/db";
import { isString } from "@antelopejs/interface-dms/utils/internal/type-check";
import { loadMemberPermissions } from "@antelopejs/interface-dms/internal/member-permissions";
import { HasPermission } from "@antelopejs/interface-dms/permissions";
import {
  AgentConnectionModel,
  MemberTokenModel,
  OAuthClientModel,
} from "../../db/models";
import type { AgentConnection } from "../../db/tables";
import {
  belongsToTenant,
  issueConnectionMemberToken,
  revokeMemberTokenIf,
} from "./member-tokens";

const MS_PER_MINUTE = 60 * 1000;
const MS_PER_DAY = 24 * 60 * MS_PER_MINUTE;

/** How long an access token of an agent connection lives. */
export const AGENT_ACCESS_TOKEN_TTL_MS = 60 * MS_PER_MINUTE;

/** How long a connection lives without a refresh: each refresh moves its expiry this far ahead. */
export const AGENT_CONNECTION_IDLE_TTL_MS = 30 * MS_PER_DAY;

/**
 * "Act through an AI agent": the permission a member needs to grant an agent
 * `read-write`, and the one the agent action tools require. Platform owners
 * hold it through `*`, workspace owners through the owner grant.
 */
export const AGENT_WRITE_PERMISSION_ID = AI_ACT_PERMISSION_ID;

/** How often `lastUsedAt` is written at most, so a busy agent does not write on every call. */
const LAST_USED_RESOLUTION_MS = MS_PER_MINUTE;

const REFRESH_TOKEN_PREFIX = "dmsr_";
const REFRESH_TOKEN_SEPARATOR = ".";
const SECRET_BYTES = 32;
const REFRESH_TOKEN_PATTERN =
  /^dmsr_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.[A-Za-z0-9_-]{43}$/;

/** Whom a new agent connection acts as, where, for which client, and how far. */
export interface AgentConnectionGrant {
  userId: string;
  tenantId: string;
  clientId: string;
  clientName: string;
  scope: MemberTokenScope;
}

/** The tokens the token endpoint answers for a connection. */
export interface IssuedAgentTokens {
  connectionId: string;
  accessToken: string;
  refreshToken: string;
  /** How long the access token lives, in seconds. */
  expiresIn: number;
  scope: MemberTokenScope;
}

/** A refresh the token endpoint was asked for. */
export interface AgentRefreshRequest {
  refreshToken: string;
  clientId: string;
  /** The scope the client asks for this access token, never wider than the connection's. */
  scope?: MemberTokenScope;
}

function hashOf(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function newRefreshToken(connectionId: string): string {
  return `${REFRESH_TOKEN_PREFIX}${connectionId}${REFRESH_TOKEN_SEPARATOR}${randomBytes(SECRET_BYTES).toString("base64url")}`;
}

/** The connection a well-formed refresh token names, read from the token alone. */
export function connectionIdOfRefreshToken(token: string): string | undefined {
  return REFRESH_TOKEN_PATTERN.exec(token)?.[1];
}

/**
 * Whether the member may grant an agent `read-write` in the tenant now: the
 * Act capability is on and they hold "Act through an AI agent".
 */
export async function mayGrantWrite(
  user: User,
  tenantId: string,
): Promise<boolean> {
  if (!aiConfig().actions) return false;
  const permissions = await loadMemberPermissions(user, tenantId, {
    memberModel: GetModel(TenantMemberModel, tenantId),
    roleModel: GetModel(RoleModel, tenantId),
  });
  return !!permissions && HasPermission(permissions, AGENT_WRITE_PERMISSION_ID);
}

/**
 * The scope the member can hold now, at most `wanted`: `read-write` falls to
 * `read` once they lose the write permission.
 */
export async function grantableScope(
  user: User,
  tenantId: string,
  wanted: MemberTokenScope,
): Promise<MemberTokenScope> {
  if (wanted === "read") return "read";
  return (await mayGrantWrite(user, tenantId)) ? "read-write" : "read";
}

/** The narrower of two scopes. */
export function narrowerScope(
  held: MemberTokenScope,
  asked: MemberTokenScope | undefined,
): MemberTokenScope {
  return held === "read" || asked === "read" ? "read" : "read-write";
}

async function touchClient(clientId: string, now: Date): Promise<void> {
  await GetModel(OAuthClientModel).update(clientId, { lastUsedAt: now });
}

async function accessTokenFor(
  connection: Pick<
    AgentConnection,
    "_id" | "userId" | "tenantId" | "scope" | "clientName"
  >,
  now: Date,
): Promise<string> {
  const { token } = await issueConnectionMemberToken(
    connection,
    AGENT_ACCESS_TOKEN_TTL_MS,
    now,
  );
  return token;
}

/**
 * Opens a connection for a grant the member approved, and issues its first
 * access and refresh tokens.
 */
export async function openAgentConnection(
  grant: AgentConnectionGrant,
  now = new Date(),
): Promise<IssuedAgentTokens> {
  const connectionId = randomUUID();
  const refreshToken = newRefreshToken(connectionId);
  const connection: Partial<AgentConnection> = {
    _id: connectionId,
    ...grant,
    refreshTokenHash: hashOf(refreshToken),
    previousRefreshTokenHash: null,
    createdAt: now,
    lastUsedAt: now,
    expiresAt: new Date(now.getTime() + AGENT_CONNECTION_IDLE_TTL_MS),
  };
  await GetModel(AgentConnectionModel).insert(connection);
  await touchClient(grant.clientId, now);
  return {
    connectionId,
    accessToken: await accessTokenFor({ _id: connectionId, ...grant }, now),
    refreshToken,
    expiresIn: AGENT_ACCESS_TOKEN_TTL_MS / 1000,
    scope: grant.scope,
  };
}

/** Deletes the connection and every access token it issued: they stop working at once. */
export async function revokeAgentConnection(
  connectionId: string,
): Promise<void> {
  await GetModel(AgentConnectionModel).delete(connectionId);
  await GetModel(MemberTokenModel).deleteByConnection(connectionId);
}

/** The connection, when it is still live for `clientId`. */
async function liveConnectionOf(
  connectionId: string,
  clientId: string,
  now: Date,
): Promise<AgentConnection | undefined> {
  const connection = await GetModel(AgentConnectionModel).get(connectionId);
  if (!connection || connection.clientId !== clientId) return undefined;
  return connection.expiresAt.getTime() > now.getTime()
    ? connection
    : undefined;
}

/**
 * Whether the connection's member may still act in its workspace: their
 * account exists and they are still a member. A connection whose member is
 * gone or was removed is revoked.
 */
async function memberStillHolds(
  connection: AgentConnection,
): Promise<User | undefined> {
  const user = await GetModel(UserModel).get(connection.userId);
  if (user && (await belongsToTenant(user, connection.tenantId))) return user;
  await revokeAgentConnection(connection._id);
  return undefined;
}

/**
 * Rotates a connection's refresh token and issues a new access token, at the
 * scope the member holds now, never wider than the connection's or than the
 * client asks, which narrows that access token alone. A refresh token the
 * connection already replaced revokes the connection, as OAuth 2.1 asks of a
 * public client's replayed refresh token.
 *
 * @returns The new tokens, or `undefined` for a refresh token that does not hold
 */
export async function refreshAgentConnection(
  request: AgentRefreshRequest,
  now = new Date(),
): Promise<IssuedAgentTokens | undefined> {
  const connectionId = connectionIdOfRefreshToken(request.refreshToken);
  if (connectionId === undefined) return undefined;
  const connection = await liveConnectionOf(
    connectionId,
    request.clientId,
    now,
  );
  if (!connection) return undefined;
  const presentedHash = hashOf(request.refreshToken);
  if (presentedHash === connection.previousRefreshTokenHash) {
    Logging.Warn(
      `[DMS] An agent connection's replaced refresh token was presented again: connection "${connectionId}" is revoked.`,
    );
    await revokeAgentConnection(connectionId);
    return undefined;
  }
  if (presentedHash !== connection.refreshTokenHash) return undefined;
  const user = await memberStillHolds(connection);
  if (!user) return undefined;
  const held = await grantableScope(
    user,
    connection.tenantId,
    connection.scope,
  );
  const scope = narrowerScope(held, request.scope);
  const refreshToken = newRefreshToken(connectionId);
  const rotated = await GetModel(AgentConnectionModel).rotateRefreshToken(
    connectionId,
    {
      presentedHash,
      nextHash: hashOf(refreshToken),
      scope: held,
      now,
      expiresAt: new Date(now.getTime() + AGENT_CONNECTION_IDLE_TTL_MS),
    },
  );
  if (!rotated) return undefined;
  await touchClient(connection.clientId, now);
  return {
    connectionId,
    accessToken: await accessTokenFor(
      {
        _id: connectionId,
        userId: connection.userId,
        tenantId: connection.tenantId,
        clientName: connection.clientName,
        scope,
      },
      now,
    ),
    refreshToken,
    expiresIn: AGENT_ACCESS_TOKEN_TTL_MS / 1000,
    scope,
  };
}

/**
 * Revokes what `token` is, for `clientId` alone (RFC 7009): a refresh token
 * revokes its whole connection, an access token itself. A token of another
 * client, or none at all, changes nothing.
 */
export async function revokeAgentCredential(
  token: string,
  clientId: string,
): Promise<void> {
  const connectionId = connectionIdOfRefreshToken(token);
  if (connectionId !== undefined) {
    const connection = await GetModel(AgentConnectionModel).get(connectionId);
    if (
      connection?.clientId === clientId &&
      connection.refreshTokenHash === hashOf(token)
    ) {
      await revokeAgentConnection(connectionId);
    }
    return;
  }
  await revokeMemberTokenIf(token, async ({ connectionId: owner }) => {
    if (!isString(owner)) return false;
    const connection = await GetModel(AgentConnectionModel).get(owner);
    return connection?.clientId === clientId;
  });
}

/** When each connection's use was last written, so most calls write nothing. */
const lastTouched = new Map<string, number>();
const MAX_TOUCHED_CONNECTIONS = 10_000;

/**
 * Records that the connection was used, at most once a minute per process:
 * what the Connected agents page shows as its last use. A failure is logged,
 * never thrown.
 */
export function touchAgentConnection(
  connectionId: string,
  now = new Date(),
): void {
  const previous = lastTouched.get(connectionId);
  if (
    previous !== undefined &&
    now.getTime() - previous < LAST_USED_RESOLUTION_MS
  ) {
    return;
  }
  lastTouched.delete(connectionId);
  lastTouched.set(connectionId, now.getTime());
  for (const oldest of lastTouched.keys()) {
    if (lastTouched.size <= MAX_TOUCHED_CONNECTIONS) break;
    lastTouched.delete(oldest);
  }
  void GetModel(AgentConnectionModel)
    .update(connectionId, { lastUsedAt: now })
    .catch((error: unknown) => {
      Logging.Warn(
        `[DMS] Could not record the last use of agent connection "${connectionId}"`,
        error,
      );
    });
}
