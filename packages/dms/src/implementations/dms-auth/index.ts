import { randomUUID } from "node:crypto";
import {
  AGENT_TOKEN_CLAIM,
  type AgentTokenClaim,
} from "@antelopejs/interface-dms/auth/internal/agent-claim";
import { readSharedUser } from "@antelopejs/interface-dms/auth/internal/request-authenticators";
import { readKeptUser } from "@antelopejs/interface-dms/internal/kept-access";
import { HTTPResult } from "@antelopejs/interface-api";
import { Logging } from "@antelopejs/interface-core/logging";
import {
  GetModel,
  toDatabase,
} from "@antelopejs/interface-database-decorators";
import type { AdminInviteEmailContext } from "@antelopejs/interface-dms/auth";
import { type User, UserModel } from "@antelopejs/interface-dms/auth/db";
import { getErrorMessage } from "@antelopejs/interface-dms/base/types";
import { GenerateHtml } from "@antelopejs/interface-dms/html-render";
export * from "./account-emails";
export {
  issueMemberToken,
  type MemberPrincipal,
  revokeMemberToken,
  verifyMemberToken,
} from "./member-tokens";
import type { MemberPrincipal, MemberTokenBinding } from "./member-tokens";
import { AdminInviteTemplate } from "./email-templates";
import { getAuthConfig, getClientBaseUrl, getConfig } from "../../config";
import {
  type AdminInviteEmailNames,
  buildAdminInviteSignupLink,
  buildAdminInviteSubject,
  resolveAdminInviteLanguage,
  recordUserActivity,
  sendHtmlEmail,
  type JwtPayload,
} from "../../utils";
import {
  isObject,
  isString,
} from "@antelopejs/interface-dms/utils/internal/type-check";
import {
  loadTokenUser,
  signUserToken,
  type VerifiedSessionClaims,
  verifiedSessionClaims,
  verifyUserToken,
} from "./token-secret";
import { assertTokenSessionAlive, loadTokenSession } from "./token-session";
import { isLiveConnection } from "./member-tokens";
import { AgentConnectionModel } from "../../db/models";
import { DatabaseUnavailable, readBeforeDeadline } from "./database-deadline";
import { INVITE_EXPIRY_DAYS } from "@antelopejs/interface-dms/invites";
import { INVITE_FULL_NAME_MAX_LENGTH } from "../../validation";

const HTTP_FORBIDDEN = 403;
const HTTP_UNAUTHORIZED = 401;
const OWNER_ONLY_ERROR_MESSAGE = "$dms.refusals.auth.owner_only";
const EMAIL_NOT_VALIDATED_ERROR = "$dms.refusals.auth.email_not_validated";
const NO_JWT_TOKEN_ERROR = "$dms.refusals.auth.no_token_provided";
const INVALID_TENANT_ASSIGNMENT_TOKEN_ERROR =
  "$dms.refusals.auth.invalid_tenant_assignment_token";
const INVALID_TWO_FACTOR_TOKEN_ERROR = "error.invalid_2fa_token";
const TWO_FACTOR_TOKEN_PURPOSE = "2fa";
const ACCESS_TOKEN_PURPOSE = "access";
/**
 * An access token the DMS signs for its own routes on behalf of an agent
 * connection: its `sessionId` claim names the connection, not a sign-in session.
 */
const AGENT_ACCESS_TOKEN_PURPOSE = "agent-access";
const AGENT_ACCESS_TOKEN_LIFETIME_SECONDS = 5 * 60;
const REFRESH_TOKEN_PURPOSE = "refresh";
const INVALID_SESSION_TOKEN_ERROR = "$dms.refusals.auth.invalid_session_token";
const MISSING_SESSION_ID_ERROR = "An access or refresh token needs a sessionId";

interface TenantTokenInput {
  tenantId: string;
  id: string;
  rawToken: string;
}

interface TokenResult {
  token: string;
  expiresIn: number;
}

/**
 * Common validation logic for user tokens
 * @param data Token data with tenantId, id, and raw token
 * @param checkEmailValidation Whether to enforce email validation requirement
 * @returns Validated user
 * @throws HTTPResult(401) if validation fails
 * @throws HTTPResult(503) when the database cannot be read to verify the session
 */
async function validateUserToken(
  data: TenantTokenInput,
  checkEmailValidation: boolean = false,
): Promise<User> {
  const claims = verifiedClaims(data.rawToken, [
    ACCESS_TOKEN_PURPOSE,
    AGENT_ACCESS_TOKEN_PURPOSE,
  ]);
  const user = await readSharedUser(data.rawToken, () =>
    claims.purpose === AGENT_ACCESS_TOKEN_PURPOSE
      ? userOfLiveConnection(claims)
      : readKeptUser(data.rawToken, () => userOfLiveSession(claims)),
  );

  void recordUserActivity(GetModel(UserModel), user).catch((error: unknown) => {
    Logging.Warn(
      `[DMS-AUTH] could not record the activity of "${user._id}"`,
      error,
    );
  });

  if (checkEmailValidation) {
    const config = getAuthConfig();
    if (config.mustValidateEmail && !user.isValidated) {
      throw new HTTPResult(HTTP_UNAUTHORIZED, EMAIL_NOT_VALIDATED_ERROR);
    }
  }

  return user;
}

async function userOfLiveSession(claims: SessionPayload): Promise<User> {
  const [user, session] = await Promise.all([
    verifiedUser(claims),
    readBeforeDeadline(() => loadTokenSession(claims.sessionId)),
  ]);
  try {
    assertTokenSessionAlive(claims.sessionId, session, user);
  } catch (error: unknown) {
    throw new HTTPResult(HTTP_UNAUTHORIZED, getErrorMessage(error));
  }
  return user;
}

async function userOfLiveConnection(claims: SessionPayload): Promise<User> {
  const [user, connection] = await Promise.all([
    verifiedUser(claims),
    readBeforeDeadline(() =>
      GetModel(AgentConnectionModel).get(claims.sessionId),
    ),
  ]);
  const owner = { userId: String(user._id), tenantId: claims.tenantId };
  if (!isLiveConnection(connection, owner, new Date())) {
    throw new HTTPResult(HTTP_UNAUTHORIZED, INVALID_SESSION_TOKEN_ERROR);
  }
  return user;
}

type SessionPayload = JwtPayload & VerifiedSessionClaims & { purpose: string };

function isSessionPayload(
  payload: string | JwtPayload,
  purposes: readonly string[],
): payload is SessionPayload {
  return (
    !isString(payload) &&
    isString(payload.purpose) &&
    purposes.includes(payload.purpose) &&
    isString(payload.id) &&
    !!payload.id &&
    isString(payload.tenantId) &&
    !!payload.tenantId &&
    isString(payload.sessionId) &&
    !!payload.sessionId
  );
}

function verifiedClaims(
  token: string,
  purposes: readonly string[],
): SessionPayload {
  const claims = verifyUserToken(token);
  if (!claims || !isSessionPayload(claims, purposes)) {
    throw new HTTPResult(HTTP_UNAUTHORIZED, INVALID_SESSION_TOKEN_ERROR);
  }
  return claims;
}

async function verifiedUser(claims: SessionPayload): Promise<User> {
  const user = await readBeforeDeadline(() => loadTokenUser(claims));
  if (!user) {
    throw new HTTPResult(HTTP_UNAUTHORIZED, INVALID_SESSION_TOKEN_ERROR);
  }
  return user;
}

export namespace internal {
  export const AuthUserAuthenticator = (data: string | undefined) => {
    if (!data) {
      throw new HTTPResult(HTTP_UNAUTHORIZED, NO_JWT_TOKEN_ERROR);
    }
    const result = verifiedSessionClaims(data);
    if (!result) {
      throw new HTTPResult(HTTP_UNAUTHORIZED, INVALID_SESSION_TOKEN_ERROR);
    }
    return {
      ...result,
      rawToken: data,
    };
  };

  export const IfAuthUserAuthenticator = (data: string | undefined) => {
    const result = data ? verifiedSessionClaims(data) : undefined;
    return data && result ? { ...result, rawToken: data } : undefined;
  };

  export const AuthRawUserValidator = async (data: TenantTokenInput) => {
    return validateUserToken(data, false);
  };

  export const AuthUserValidator = async (data: TenantTokenInput) => {
    return validateUserToken(data, true);
  };

  export const IfAuthUserValidator = async (
    data: TenantTokenInput | undefined,
  ): Promise<User | undefined> => {
    if (!data) {
      return undefined;
    }
    try {
      return await validateUserToken(data, true);
    } catch (error: unknown) {
      if (error instanceof DatabaseUnavailable) throw error;
      return undefined;
    }
  };

  export const AuthOwnerOnlyValidator = async (data: TenantTokenInput) => {
    const user = await validateUserToken(data, true);
    if (!user.owner) {
      throw new HTTPResult(HTTP_FORBIDDEN, OWNER_ONLY_ERROR_MESSAGE);
    }
    return user;
  };
}

const BEARER_SCHEME = /^Bearer\s+(\S+)$/i;

/**
 * Whether a request carries a bearer token the DMS no longer accepts: expired,
 * signed with a rotated key, bound to a signed-out session, or naming a user
 * that is gone. `IfAuthUser` reads such a request as anonymous; this tells it
 * apart from one that sent nothing.
 * An unvalidated e-mail is not a rejection — the token itself is still good.
 *
 * @param authorization The raw `authorization` header, possibly absent
 * @throws HTTPResult(503) when the database cannot be read to verify the token
 */
export async function isRejectedBearerToken(
  authorization: string | undefined,
): Promise<boolean> {
  const token = authorization?.match(BEARER_SCHEME)?.[1];
  if (!token) {
    return false;
  }
  const data = internal.IfAuthUserAuthenticator(token);
  if (!data) {
    return true;
  }
  try {
    await validateUserToken(data, false);
    return false;
  } catch (error: unknown) {
    if (error instanceof DatabaseUnavailable) throw error;
    return true;
  }
}

/**
 * Whether a request's bearer token is one the DMS signed for an agent acting
 * for a member through `/dms/mcp`: it carries the agent claim, which a
 * browser's token never does.
 *
 * @param authorization The raw `authorization` header, possibly absent
 */
export function isAgentBearerToken(authorization: string | undefined): boolean {
  const token = authorization?.match(BEARER_SCHEME)?.[1];
  if (!token) return false;
  return verifyUserToken(token)?.[AGENT_TOKEN_CLAIM] !== undefined;
}

function requireSessionId(sessionId: string | undefined): string {
  if (!sessionId) {
    throw new Error(MISSING_SESSION_ID_ERROR);
  }
  return sessionId;
}

/** The claims that bind an agent's access token to what its member token lives with. */
function bindingClaims(binding: MemberTokenBinding) {
  if (binding.kind === "connection") {
    return {
      sessionId: binding.connectionId,
      purpose: AGENT_ACCESS_TOKEN_PURPOSE,
      lifetimeSeconds: AGENT_ACCESS_TOKEN_LIFETIME_SECONDS,
    };
  }
  return {
    sessionId: requireSessionId(binding.sessionId),
    purpose: ACCESS_TOKEN_PURPOSE,
    lifetimeSeconds: Math.floor(getAuthConfig().accessTokenLifetime / 1000),
  };
}

/**
 * Sign the access token an agent holding the member token `principal` calls
 * the DMS's routes with, marked as the agent's with the member token's id and
 * client for the audit trail. A token of a sign-in session is the member's
 * own access token, bound to that session. A token of an agent connection is
 * a short-lived `agent-access` token whose `sessionId` claim names the
 * connection: the routes accept it while the connection lives, for its user
 * and tenant. It never leaves the backend; the MCP data tools send it only
 * to the backend's own origin.
 *
 * @throws Error when a session-bound principal names no session
 */
export function generateMemberAccessToken(
  principal: MemberPrincipal,
): TokenResult {
  const agent: AgentTokenClaim = {};
  if (principal.tokenId !== undefined) agent.tokenId = principal.tokenId;
  if (principal.client !== undefined) agent.client = principal.client;
  const { sessionId, purpose, lifetimeSeconds } = bindingClaims(
    principal.binding,
  );
  const token = signUserToken(
    principal.user,
    {
      tenantId: principal.tenantId,
      sessionId,
      purpose,
      [AGENT_TOKEN_CLAIM]: agent,
    },
    lifetimeSeconds,
  );
  return { token, expiresIn: lifetimeSeconds * 1000 };
}

/**
 * Sign an access token bound to the session `sessionId`.
 *
 * @throws Error when `sessionId` is missing or empty
 */
export function generateAccessToken(
  tenantId: string,
  user: User,
  sessionId?: string,
): TokenResult {
  const config = getAuthConfig();
  const token = signUserToken(
    user,
    {
      tenantId,
      sessionId: requireSessionId(sessionId),
      purpose: ACCESS_TOKEN_PURPOSE,
    },
    Math.floor(config.accessTokenLifetime / 1000),
  );

  return {
    token,
    expiresIn: config.accessTokenLifetime,
  };
}

/**
 * Sign a refresh token bound to the session `sessionId`.
 *
 * @throws Error when `sessionId` is missing or empty
 */
export function generateRefreshToken(
  tenantId: string,
  user: User,
  sessionId?: string,
): TokenResult {
  const config = getAuthConfig();
  const token = signUserToken(
    user,
    {
      tenantId,
      sessionId: requireSessionId(sessionId),
      purpose: REFRESH_TOKEN_PURPOSE,
      jti: randomUUID(),
    },
    Math.floor(config.refreshTokenLifetime / 1000),
  );

  return {
    token,
    expiresIn: config.refreshTokenLifetime,
  };
}

/**
 * The claims of a refresh token, and the user its `key` MAC was checked
 * against. Sign what the token buys for that very user: one read again may
 * hold a key rotated since, which would outlive the rotation.
 *
 * @throws HTTPResult(401) for any token that is not a live refresh token
 */
export async function verifyRefreshToken(
  token: string,
): Promise<{ claims: VerifiedSessionClaims; user: User }> {
  const claims = verifiedClaims(token, [REFRESH_TOKEN_PURPOSE]);
  return { claims, user: await verifiedUser(claims) };
}

export async function validateRefreshToken(
  token: string,
): Promise<VerifiedSessionClaims> {
  return (await verifyRefreshToken(token)).claims;
}

const TWO_FACTOR_TOKEN_LIFETIME_MS = 5 * 60 * 1000;
const TENANT_ASSIGNMENT_TOKEN_LIFETIME_MS = 15 * 60 * 1000;
const TENANT_ASSIGNMENT_PURPOSE = "tenant-assignment";

export function generateTwoFactorToken(
  tenantId: string,
  user: User,
  claims: JwtPayload = {},
): TokenResult {
  const token = signUserToken(
    user,
    {
      ...claims,
      tenantId,
      purpose: TWO_FACTOR_TOKEN_PURPOSE,
      jti: randomUUID(),
    },
    Math.floor(TWO_FACTOR_TOKEN_LIFETIME_MS / 1000),
  );

  return { token, expiresIn: TWO_FACTOR_TOKEN_LIFETIME_MS };
}

export function generateTenantAssignmentToken(user: User): TokenResult {
  const token = signUserToken(
    user,
    { purpose: TENANT_ASSIGNMENT_PURPOSE },
    Math.floor(TENANT_ASSIGNMENT_TOKEN_LIFETIME_MS / 1000),
  );
  return { token, expiresIn: TENANT_ASSIGNMENT_TOKEN_LIFETIME_MS };
}

interface PurposeTokenClaims {
  id: string;
  purpose: string;
}

interface VerifiedPurposeToken {
  claims: JwtPayload & PurposeTokenClaims;
  user: User;
}

function isPurposeClaims(
  claims: JwtPayload | null,
  purpose: string,
): claims is JwtPayload & PurposeTokenClaims {
  return claims !== null && claims.purpose === purpose && isString(claims.id);
}

async function verifyPurposeToken(
  token: string,
  purpose: string,
  refusal:
    | typeof INVALID_TENANT_ASSIGNMENT_TOKEN_ERROR
    | typeof INVALID_TWO_FACTOR_TOKEN_ERROR,
): Promise<VerifiedPurposeToken> {
  const claims = verifyUserToken(token);
  if (!isPurposeClaims(claims, purpose)) {
    throw new HTTPResult(HTTP_UNAUTHORIZED, refusal);
  }
  const user = await readBeforeDeadline(() => loadTokenUser(claims));
  if (!user) {
    throw new HTTPResult(HTTP_UNAUTHORIZED, refusal);
  }
  return { claims, user };
}

export async function validateTenantAssignmentToken(token: string) {
  const { claims, user } = await verifyPurposeToken(
    token,
    TENANT_ASSIGNMENT_PURPOSE,
    INVALID_TENANT_ASSIGNMENT_TOKEN_ERROR,
  );
  return { id: claims.id, user };
}

export async function validateTwoFactorToken(token: string) {
  const { claims, user } = await verifyPurposeToken(
    token,
    TWO_FACTOR_TOKEN_PURPOSE,
    INVALID_TWO_FACTOR_TOKEN_ERROR,
  );
  if (!isString(claims.tenantId) || !isString(claims.jti)) {
    throw new HTTPResult(HTTP_UNAUTHORIZED, INVALID_TWO_FACTOR_TOKEN_ERROR);
  }
  return { ...claims, tenantId: claims.tenantId, user };
}

const BUILTIN_SENSITIVE_USER_KEYS: string[] = [
  "_internal",
  "validationToken",
  "validationRequestedAt",
  "forgotPasswordRequestedAt",
  "forgotPasswordToken",
  "authKey",
  "twoFactorSecret",
  "twoFactorPendingSecret",
  "twoFactorTotpLastStep",
  "twoFactorBackupCodes",
  "twoFactorEmailCode",
  "twoFactorEmailCodeRequestedAt",
];

function isPropertyBag(value: unknown): value is Record<string, unknown> {
  return isObject(value) && value !== null;
}

/**
 * Deletes `dottedKey` from `target`, whose nested objects another row may
 * share: each one on the way is replaced by a copy.
 */
function deleteNestedKey(target: User, dottedKey: string) {
  const parts = dottedKey.split(".");
  const lastPart = parts.pop() ?? dottedKey;
  let current: unknown = target;

  for (const part of parts) {
    if (!isPropertyBag(current) || !Object.hasOwn(current, part)) return;
    const nested = current[part];
    if (!isPropertyBag(nested)) return;
    const copy = Array.isArray(nested) ? [...nested] : { ...nested };
    current[part] = copy;
    current = copy;
  }

  if (isPropertyBag(current)) delete current[lastPart];
}

export function sanitizeUser(user: User): Partial<User> {
  const config = getAuthConfig();
  const sensitiveKeys = [
    ...BUILTIN_SENSITIVE_USER_KEYS,
    ...config.userSensitiveKeys,
  ];

  const result = toDatabase(user);

  for (const key of sensitiveKeys) {
    if (key.includes(".")) {
      deleteNestedKey(result, key);
    } else {
      Reflect.deleteProperty(result, key);
    }
  }

  return result;
}

export async function sendAdminInviteEmail(
  email: string,
  token: string,
  inviteeName?: string,
  context: AdminInviteEmailContext = {},
): Promise<void> {
  const signupLink = buildAdminInviteSignupLink(getClientBaseUrl() ?? "", {
    email,
    token,
    inviteeName,
    language: context.language,
  });
  const language = resolveAdminInviteLanguage(context.language);
  const names: AdminInviteEmailNames = {
    workspaceName: context.workspaceName,
    inviterName: context.inviterName?.slice(0, INVITE_FULL_NAME_MAX_LENGTH),
    platformName: getConfig().meta?.title || undefined,
  };

  const html = await GenerateHtml(
    AdminInviteTemplate,
    {
      email,
      signupLink,
      expiresInDays: INVITE_EXPIRY_DAYS,
      ...names,
    },
    language,
  );

  const result = await sendHtmlEmail({
    to: email,
    subject: buildAdminInviteSubject(names, language),
    html,
  });

  if (!result.success) {
    Logging.Error(
      `[DMS-AUTH] Failed to send invite email to "${email}": ${result.error?.message}`,
    );
    throw new Error(`Failed to send email: ${result.error?.message}`);
  }

  Logging.Info(`[DMS-AUTH] Invite email sent to "${email}"`);
}

export { notifyWelcome as NotifyWelcome } from "../../utils";
export { notifyCollaboratorJoined as NotifyCollaboratorJoined } from "../../hooks";
export { parseUserAgent as ParseUserAgent } from "../../utils";
