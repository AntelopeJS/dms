import { assert } from "@antelopejs/interface-api-util";
import { GetModel } from "@antelopejs/interface-database-decorators";
import type { User, UserModel } from "@antelopejs/interface-dms/auth/db";
import { getAuthConfig } from "../../config";
import { SignInAttemptsModel } from "../../db/models";
import { claimAccountTry, type TryBudget } from "../../hooks";
import {
  FAILURES_PER_ACCOUNT,
  hasLiveValidationCode,
  LOGIN_WINDOW_MS,
  writeUser,
} from "../../utils";
import { authSchema } from "../../validation";

const EMAIL_VALIDATION_TRIES: TryBudget = {
  kind: "email_validation",
  limit: FAILURES_PER_ACCOUNT,
  windowMs: LOGIN_WINDOW_MS,
  message: "error.too_many_email_validation_attempts",
};

/**
 * Validates the account with the code sent to its address. Every try counts
 * against the account, whichever code it was for: past the sign-in form's
 * number of tries within its window, every try is refused with 429, the right
 * code included.
 */
export async function verifyEmail(
  userModel: UserModel,
  user: User,
  body: ReturnType<typeof authSchema.verifyEmail.parse>,
): Promise<void> {
  const config = getAuthConfig();
  const { token } = body;

  assert(config.mustValidateEmail, 400, "error.email_validation_disabled");

  assert(!user.isValidated, 400, "error.email_already_validated");
  await claimAccountTry(user._id, EMAIL_VALIDATION_TRIES, new Date());
  assert(
    user.validationToken === token.toUpperCase(),
    400,
    "error.invalid_token",
  );
  assert(hasLiveValidationCode(user), 400, "error.token_expired");

  await writeUser(userModel, user, {
    isValidated: true,
    validationToken: null,
    validationRequestedAt: null,
  });
  await GetModel(SignInAttemptsModel).forgetAccountTries(
    user._id,
    EMAIL_VALIDATION_TRIES.kind,
  );
}
