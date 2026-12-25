import crypto from "node:crypto";
import { assert } from "@antelopejs/interface-api-util";
import { validateTwoFactorToken } from "@antelopejs/interface-dms/auth";
import type {
  SessionModel,
  UserModel,
} from "@antelopejs/interface-dms/auth/db";
import {
  notifyBackupCodeUsed,
  acceptTotpCode,
  consumeEmailCode,
  emailCodeMatches,
  isEmailCodeExpired,
} from "../../utils";
import type { ClientOrigin } from "../../utils";
import { authSchema } from "../../validation";
import { pickInitialTenantId } from "./pick-tenant";
import { completeSignIn } from "./session-response";
import { answerTwoFactorChallenge } from "./two-factor-throttle";
import type { AuthResponse, TenantAssignmentRequiredResponse } from "./types";
import { fireAndForget } from "@antelopejs/interface-dms/utils/fire-and-forget";

type VerifyMethod = "totp" | "email" | "backup";

interface VerifyMethodParams {
  user: Awaited<ReturnType<typeof validateTwoFactorToken>>["user"];
  code: string;
  userModel: UserModel;
}

const verifyMethods: Record<
  VerifyMethod,
  (params: VerifyMethodParams) => Promise<void>
> = {
  async totp({ user, code, userModel }) {
    assert(
      user.twoFactorMethods?.includes("totp"),
      401,
      "error.2fa_method_not_enabled",
    );
    assert(user.twoFactorSecret, 401, "error.2fa_not_configured");
    assert(
      await acceptTotpCode(userModel, user, user.twoFactorSecret, code),
      401,
      "error.invalid_2fa_code",
    );
  },

  async email({ user, code, userModel }) {
    assert(
      user.twoFactorMethods?.includes("email"),
      401,
      "error.2fa_method_not_enabled",
    );
    assert(user.twoFactorEmailCode, 401, "error.2fa_code_expired");
    assert(!isEmailCodeExpired(user), 401, "error.2fa_code_expired");
    assert(emailCodeMatches(user, code), 401, "error.invalid_2fa_code");

    consumeEmailCode(user);
    await userModel.update(user);
  },

  async backup({ user, code, userModel }) {
    assert(user.twoFactorBackupCodes?.length > 0, 401, "error.no_backup_codes");

    const codeHash = crypto.createHash("sha256").update(code).digest("hex");
    const matchIndex = user.twoFactorBackupCodes.indexOf(codeHash);
    assert(matchIndex >= 0, 401, "error.invalid_backup_code");

    user.twoFactorBackupCodes.splice(matchIndex, 1);
    await userModel.update(user);
  },
};

/**
 * Answer a two-factor challenge. A challenge given to a user who belonged to
 * no workspace carries an empty tenant, looked up again once the code is right.
 */
export async function verify2FA(
  userModel: UserModel,
  sessionModel: SessionModel,
  body: ReturnType<typeof authSchema.verify2FA.parse>,
  userAgent: string,
  origin: ClientOrigin,
): Promise<AuthResponse | TenantAssignmentRequiredResponse> {
  const { token, code, method } = body;

  const { user, tenantId } = await validateTwoFactorToken(token);

  const verifier = verifyMethods[method];
  assert(verifier, 400, "error.invalid_2fa_method");
  await answerTwoFactorChallenge(user._id, token, () =>
    verifier({ user, code, userModel }),
  );
  if (method === "backup") {
    fireAndForget(
      notifyBackupCodeUsed(user._id, user.twoFactorBackupCodes?.length ?? 0),
      "backup code used notification",
    );
  }

  return completeSignIn(
    sessionModel,
    tenantId || (await pickInitialTenantId(user._id)),
    user,
    userAgent,
    origin,
  );
}
