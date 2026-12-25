import { assert } from "@antelopejs/interface-api-util";
import {
  generateAccessToken,
  generateRefreshToken,
  validateRefreshToken,
} from "@antelopejs/interface-dms/auth";
import type {
  SessionModel,
  UserModel,
} from "@antelopejs/interface-dms/auth/db";
import { announceSignInsEnded } from "../../realtime";
import { authSchema } from "../../validation";
import { assertBelongsToTenant } from "./tenant-membership";
import type { AuthResponse } from "./types";

export async function refresh(
  userModel: UserModel,
  sessionModel: SessionModel,
  body: ReturnType<typeof authSchema.refresh.parse>,
): Promise<AuthResponse> {
  const { token } = body;

  const tokenPayload = await validateRefreshToken(token);
  assert(tokenPayload.sessionId, 401, "error.invalid_token");

  const user = await userModel.get(tokenPayload.id);
  assert(user, 401, "error.invalid_token");

  const { tenantId } = tokenPayload;
  assert(tenantId, 401, "error.invalid_token");
  await assertBelongsToTenant(user, tenantId);

  const accessTokenData = await generateAccessToken(
    tenantId,
    user,
    tokenPayload.sessionId,
  );

  const refreshTokenData = await generateRefreshToken(
    tenantId,
    user,
    tokenPayload.sessionId,
  );
  const refreshToken = await sessionModel.rotateRefreshToken(
    tokenPayload.sessionId,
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
