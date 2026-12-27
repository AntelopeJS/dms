import { assert } from "@antelopejs/interface-api-util";
import {
  generateAccessToken,
  generateRefreshToken,
  sanitizeUser,
} from "@antelopejs/interface-dms/auth";
import type { SessionModel } from "@antelopejs/interface-dms/auth/db";
import { validateSessionHandoffToken } from "../../implementations/dms-auth/services";
import { announceSignInsEnded } from "../../realtime";
import { authSchema } from "../../validation";
import { assertBelongsToTenant } from "./tenant-membership";
import type { AuthResponse } from "./types";

const HTTP_UNAUTHORIZED = 401;

/**
 * Trades a session handoff token for a fresh token pair of its session. The
 * handoff sits in the session's refresh slot, so the trade rotates it out: the
 * same token gets the same refresh token again for the 15 seconds
 * `SessionModel.rotateRefreshToken` gives a rotation, and ends the session
 * after that. Like a refresh, it is refused with 403 once the user no longer
 * belongs to the session's workspace.
 *
 * @param sessionModel Sessions model
 * @param body `{ token }`
 * @returns The session's new token pair
 */
export async function redeemSessionHandoff(
  sessionModel: SessionModel,
  body: ReturnType<typeof authSchema.sessionHandoff.parse>,
): Promise<AuthResponse> {
  const { token } = body;
  const { user, tenantId, sessionId } =
    await validateSessionHandoffToken(token);
  await assertBelongsToTenant(user, tenantId);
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
  assert(refreshToken, HTTP_UNAUTHORIZED, "error.session_expired");
  const accessTokenData = await generateAccessToken(tenantId, user, sessionId);
  return {
    token_type: "Bearer",
    access_token: accessTokenData.token,
    expires_in: accessTokenData.expiresIn,
    refresh_token: refreshToken,
    user: await sanitizeUser(user),
  };
}
