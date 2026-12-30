import { sanitizeUser } from "@antelopejs/interface-dms/auth";
import type { SessionModel } from "@antelopejs/interface-dms/auth/db";
import { validateSessionHandoffToken } from "../../implementations/dms-auth/services";
import { authSchema } from "../../validation";
import { rotateSessionTokens } from "./refresh";
import type { AuthResponse } from "./types";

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
  const response = await rotateSessionTokens(
    sessionModel,
    user,
    tenantId,
    sessionId,
    token,
  );
  return {
    ...response,
    user: await sanitizeUser(user),
  };
}
