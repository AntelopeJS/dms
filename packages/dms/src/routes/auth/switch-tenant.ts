import { assert } from "@antelopejs/interface-api-util";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { TenantMemberModel } from "@antelopejs/interface-dms/db";
import {
  generateAccessToken,
  generateRefreshToken,
} from "@antelopejs/interface-dms/auth";
import type { SessionModel } from "@antelopejs/interface-dms/auth/db";
import { z } from "zod";
import { verifyRefreshToken } from "../../implementations/dms-auth";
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
  sessionModel: SessionModel,
  body: ReturnType<typeof switchTenantSchema.parse>,
): Promise<AuthResponse> {
  const { refreshToken, tenantId } = body;

  const { user, claims } = await verifyRefreshToken(refreshToken);

  await assertMembership(user._id, tenantId);

  const { sessionId } = claims;
  const accessTokenData = await generateAccessToken(tenantId, user, sessionId);

  const refreshTokenData = await generateRefreshToken(
    tenantId,
    user,
    sessionId,
  );
  const nextRefreshToken = refreshTokenData.token;

  const isExchanged = await sessionModel.exchangeRefreshToken(
    sessionId,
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
