import { assert } from "@antelopejs/interface-api-util";
import {
  generateAccessToken,
  generateRefreshToken,
} from "@antelopejs/interface-dms/auth";
import type { SessionModel, User } from "@antelopejs/interface-dms/auth/db";
import { verifyRefreshToken } from "../../implementations/dms-auth";
import { announceSignInsEnded } from "../../realtime";
import { authSchema } from "../../validation";
import { assertBelongsToTenant } from "./tenant-membership";
import type { AuthResponse } from "./types";

const HTTP_UNAUTHORIZED = 401;

export async function rotateSessionTokens(
  sessionModel: SessionModel,
  user: User,
  tenantId: string,
  sessionId: string,
  currentToken: string,
): Promise<AuthResponse> {
  await assertBelongsToTenant(user, tenantId);

  const refreshTokenData = await generateRefreshToken(
    tenantId,
    user,
    sessionId,
  );
  const refreshToken = await sessionModel.rotateRefreshToken(
    sessionId,
    currentToken,
    refreshTokenData.token,
  );
  if (!refreshToken) announceSignInsEnded(user._id);
  assert(refreshToken, HTTP_UNAUTHORIZED, "error.session_expired");

  const accessTokenData = await generateAccessToken(tenantId, user, sessionId);
  return {
    token_type: "Bearer",
    access_token: accessTokenData.token,
    expires_in: accessTokenData.expiresIn,
    refresh_token: refreshToken,
  };
}

export async function refresh(
  sessionModel: SessionModel,
  body: ReturnType<typeof authSchema.refresh.parse>,
): Promise<AuthResponse> {
  const { token } = body;
  const { user, claims } = await verifyRefreshToken(token);
  return rotateSessionTokens(
    sessionModel,
    user,
    claims.tenantId,
    claims.sessionId,
    token,
  );
}
