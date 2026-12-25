import type {
  SessionModel,
  UserModel,
} from "@antelopejs/interface-dms/auth/db";
import { revokeAllSessions } from "../../pages/account";
import { NO_PASSWORD_RESET, notifyPasswordReset } from "../../utils";
import { authSchema } from "../../validation";
import { fireAndForget } from "@antelopejs/interface-dms/utils/fire-and-forget";
import { issueDeviceToken } from "./device-token";
import { assertResetCode } from "./reset-code";
import type { PasswordResetResponse } from "./types";

/**
 * Sets a new password once the emailed reset code is proven, and signs out
 * every session: whoever had access to the account loses it at once. The
 * answer marks the device as known, so the sign-in that follows is not
 * refused for tries made from others.
 */
export async function resetPassword(
  userModel: UserModel,
  sessionModel: SessionModel,
  body: ReturnType<typeof authSchema.reset.parse>,
): Promise<PasswordResetResponse> {
  const { email, token, password } = body;
  const user = await assertResetCode(userModel, email, token);

  await revokeAllSessions(user, sessionModel, userModel, {
    password,
    passwordChangedAt: new Date(),
    ...NO_PASSWORD_RESET,
  });

  fireAndForget(
    notifyPasswordReset(user._id, user.email),
    "password reset notification",
  );
  return { device_token: issueDeviceToken(user) };
}
