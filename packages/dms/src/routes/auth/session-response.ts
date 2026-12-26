import {
  createSession,
  generateAccessToken,
  generateRefreshToken,
  generateTenantAssignmentToken,
  generateTwoFactorToken,
  sanitizeUser,
} from "@antelopejs/interface-dms/auth";
import type { SessionModel, User } from "@antelopejs/interface-dms/auth/db";
import type { ClientOrigin } from "../../utils";
import { recordSignIn } from "../../hooks";
import { issueDeviceToken } from "./device-token";
import { pickInitialTenantId } from "./pick-tenant";
import type {
  AuthResponse,
  TenantAssignmentRequiredResponse,
  TwoFactorRequiredResponse,
} from "./types";

export type LoginOutcome =
  | AuthResponse
  | TwoFactorRequiredResponse
  | TenantAssignmentRequiredResponse;

/**
 * Open a session for an already authenticated user and mint its token pair.
 *
 * @param sessionModel Sessions model
 * @param tenantId Tenant the session is scoped to
 * @param user Authenticated user
 * @param userAgent Requesting user agent
 * @param origin Requesting address and country
 * @returns Bearer token payload
 */
export async function issueAuthResponse(
  sessionModel: SessionModel,
  tenantId: string,
  user: User,
  userAgent: string,
  origin: ClientOrigin,
): Promise<AuthResponse> {
  const sessionId = await createSession(
    sessionModel,
    user._id,
    userAgent,
    origin.ip,
  );

  const accessTokenData = await generateAccessToken(tenantId, user, sessionId);
  const refreshTokenData = await generateRefreshToken(
    tenantId,
    user,
    sessionId,
  );

  await sessionModel.replaceRefreshToken(sessionId, refreshTokenData.token);

  return {
    token_type: "Bearer",
    access_token: accessTokenData.token,
    expires_in: accessTokenData.expiresIn,
    refresh_token: refreshTokenData.token,
    user: await sanitizeUser(user),
    device_token: issueDeviceToken(user),
  };
}

/**
 * Finish a sign-in whose every required factor is proven: a session in the
 * tenant, or a tenant assignment handover when the user belongs to no
 * workspace yet. The handover ends in a session too, so no caller reaches this
 * before the second factor of an account that has one.
 *
 * @param sessionModel Sessions model
 * @param tenantId Tenant the session is scoped to, if the user has one
 * @param user Authenticated user
 * @param userAgent Requesting user agent
 * @param origin Requesting address and country
 * @returns Session, or tenant assignment handover
 */
export async function completeSignIn(
  sessionModel: SessionModel,
  tenantId: string | undefined,
  user: User,
  userAgent: string,
  origin: ClientOrigin,
): Promise<AuthResponse | TenantAssignmentRequiredResponse> {
  if (tenantId === undefined) {
    const { token: assignmentToken } =
      await generateTenantAssignmentToken(user);
    return {
      requires_tenant_assignment: true,
      tenant_assignment_token: assignmentToken,
      user: await sanitizeUser(user),
    };
  }

  await recordSignIn(user, userAgent, origin);

  return issueAuthResponse(sessionModel, tenantId, user, userAgent, origin);
}

/**
 * Turn a proven identity into the outcome a login endpoint returns: a
 * two-factor challenge when the account has a second factor, whether or not it
 * belongs to a workspace, or else what {@link completeSignIn} answers.
 *
 * Shared by every entry point that authenticates an existing account, so all
 * of them enforce the same second factor and workspace prerequisites.
 *
 * @param sessionModel Sessions model
 * @param user Authenticated user
 * @param userAgent Requesting user agent
 * @param origin Requesting address and country
 * @returns Session, two-factor challenge, or tenant assignment handover
 */
export async function resolveLoginOutcome(
  sessionModel: SessionModel,
  user: User,
  userAgent: string,
  origin: ClientOrigin,
  preferredTenantId?: string,
): Promise<LoginOutcome> {
  const tenantId = preferredTenantId ?? (await pickInitialTenantId(user._id));

  if (user.twoFactorMethods?.length > 0) {
    const { token } = await generateTwoFactorToken(tenantId ?? "", user);
    return {
      requires_2fa: true,
      two_factor_token: token,
      methods: user.twoFactorMethods,
    };
  }

  return completeSignIn(sessionModel, tenantId, user, userAgent, origin);
}
