import { assert } from "@antelopejs/interface-api-util";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { TenantMemberModel } from "@antelopejs/interface-dms/db";
import {
  generateAccessToken,
  generateRefreshToken,
  validateRefreshToken,
} from "@antelopejs/interface-dms/auth";
import type {
  SessionModel,
  UserModel,
} from "@antelopejs/interface-dms/auth/db";
import { z } from "zod";
import { announceSignInsEnded } from "../../realtime";
import type { AuthResponse } from "./types";

const HTTP_FORBIDDEN = 403;

export const switchTenantSchema = z.object({
  refreshToken: z.string().min(1),
  tenantId: z.string().min(1),
});

async function assertMembership(
  userId: string,
  tenantId: string,
): Promise<void> {
  const memberModel = GetModel(TenantMemberModel, tenantId);
  const member = await memberModel.getByUser(userId);
  assert(member, HTTP_FORBIDDEN, "error.not_a_member");
}

export async function switchTenant(
  userModel: UserModel,
  sessionModel: SessionModel,
  body: ReturnType<typeof switchTenantSchema.parse>,
): Promise<AuthResponse> {
  const { refreshToken, tenantId } = body;

  const tokenPayload = await validateRefreshToken(refreshToken);
  assert(tokenPayload.sessionId, 401, "error.invalid_token");

  const user = await userModel.get(tokenPayload.id);
  assert(user, 401, "error.invalid_token");

  await assertMembership(user._id, tenantId);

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
  const nextRefreshToken = refreshTokenData.token;

  const isExchanged = await sessionModel.exchangeRefreshToken(
    tokenPayload.sessionId,
    refreshToken,
    nextRefreshToken,
  );
  if (!isExchanged) announceSignInsEnded(user._id);
  assert(isExchanged, 401, "error.session_expired");

  return {
    token_type: "Bearer",
    access_token: accessTokenData.token,
    expires_in: accessTokenData.expiresIn,
    refresh_token: nextRefreshToken,
  };
}
