import { assert } from "@antelopejs/interface-api-util";
import {
  generateAccessToken,
  generateRefreshToken,
} from "@antelopejs/interface-dms/auth";
import type { SessionModel } from "@antelopejs/interface-dms/auth/db";
import { verifyRefreshToken } from "../../implementations/dms-auth";
import { announceSignInsEnded } from "../../realtime";
import { authSchema } from "../../validation";
import { assertBelongsToTenant } from "./tenant-membership";
import type { AuthResponse } from "./types";

export async function refresh(
  sessionModel: SessionModel,
  body: ReturnType<typeof authSchema.refresh.parse>,
): Promise<AuthResponse> {
  const { token } = body;

  const { user, claims } = await verifyRefreshToken(token);
  const { tenantId, sessionId } = claims;
  await assertBelongsToTenant(user, tenantId);

  const accessTokenData = await generateAccessToken(tenantId, user, sessionId);

  const refreshTokenData = await generateRefreshToken(
    tenantId,
    user,
    sessionId,
  );
  const refreshToken = await sessionModel.rotateRefreshToken(
    sessionId,
    token,
    refreshTokenData.token,
  );
  if (!refreshToken) announceSignInsEnded(user._id);
  assert(refreshToken, 401, "error.session_expired");

  return {
    token_type: "Bearer",
    access_token: accessTokenData.token,
    expires_in: accessTokenData.expiresIn,
    refresh_token: refreshToken,
  };
}
