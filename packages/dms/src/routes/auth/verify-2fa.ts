import { assert } from "@antelopejs/interface-api-util";
import { validateTwoFactorToken } from "@antelopejs/interface-dms/auth";
import type {
  SessionModel,
  UserModel,
} from "@antelopejs/interface-dms/auth/db";
import {
  notifyBackupCodeUsed,
  acceptBackupCode,
  acceptEmailCode,
  acceptTotpCode,
  isEmailCodeExpired,
} from "../../utils";
import type { ClientOrigin } from "../../utils";
import { authSchema } from "../../validation";
import {
  joinThroughInvite,
  resolveInviteOfAccount,
  resolveValidInvite,
} from "./invite";
import {
  bindLoginProvider,
  challengeMethods,
  pendingLinkOf,
} from "./link-challenge";
import { pickInitialTenantId } from "./pick-tenant";
import { completeSignIn } from "./session-response";
import { answerTwoFactorChallenge } from "./two-factor-throttle";
import type { AuthResponse, TenantAssignmentRequiredResponse } from "./types";
import { fireAndForget } from "@antelopejs/interface-dms/utils/fire-and-forget";

type VerifyMethod = "totp" | "email" | "backup";

interface VerifyMethodParams {
  user: Awaited<ReturnType<typeof validateTwoFactorToken>>["user"];
  code: string;
  /** The methods that answer the challenge. */
  methods: string[];
  userModel: UserModel;
}

const verifyMethods: Record<
  VerifyMethod,
  (params: VerifyMethodParams) => Promise<void>
> = {
  async totp({ user, code, methods, userModel }) {
    assert(methods.includes("totp"), 401, "error.2fa_method_not_enabled");
    assert(user.twoFactorSecret, 401, "error.2fa_not_configured");
    assert(
      await acceptTotpCode(userModel, user, user.twoFactorSecret, code),
      401,
      "error.invalid_2fa_code",
    );
  },

  async email({ user, code, methods, userModel }) {
    assert(methods.includes("email"), 401, "error.2fa_method_not_enabled");
    assert(user.twoFactorEmailCode, 401, "error.2fa_code_expired");
    assert(!isEmailCodeExpired(user), 401, "error.2fa_code_expired");
    assert(
      await acceptEmailCode(userModel, user, code),
      401,
      "error.invalid_2fa_code",
    );
  },

  async backup({ user, code, userModel }) {
    assert(user.twoFactorBackupCodes?.length > 0, 401, "error.no_backup_codes");
    assert(
      await acceptBackupCode(userModel, user, code),
      401,
      "error.invalid_backup_code",
    );
  },
};

/**
 * Answer a two-factor challenge. A challenge given to a user who belonged to
 * no workspace carries an empty tenant, looked up again once the code is right.
 * A challenge issued for a provider account binds it once the code is right.
 * With the token of an invitation, the account joins its workspace first. One
 * the challenge carries is held to the address the provider verified.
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

  const link = pendingLinkOf(token);
  const methods = challengeMethods(user, link);
  const verifier = verifyMethods[method];
  assert(verifier, 400, "error.invalid_2fa_method");
  await answerTwoFactorChallenge(user._id, token, () =>
    verifier({ user, code, methods, userModel }),
  );
  if (method === "backup") {
    fireAndForget(
      notifyBackupCodeUsed(user._id, user.twoFactorBackupCodes?.length ?? 0),
      "backup code used notification",
    );
  }

  if (link) await bindLoginProvider(user, link);
  const resolved = link?.invite
    ? await resolveValidInvite(link.invite, link.email)
    : body.invite && (await resolveInviteOfAccount(body.invite, user));
  if (resolved) {
    const member = await joinThroughInvite(userModel, user, resolved);
    return completeSignIn(
      sessionModel,
      resolved.tenantId,
      member,
      userAgent,
      origin,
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
