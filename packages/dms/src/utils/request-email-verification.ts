import { assert } from "@antelopejs/interface-api-util";
import { sendEmailValidationEmail } from "@antelopejs/interface-dms/auth";
import type { User, UserModel } from "@antelopejs/interface-dms/auth/db";
import randomstring from "randomstring";
import { getAuthConfig } from "../config";

const EMAIL_VERIFICATION_RATE_LIMIT_MS = 60 * 1000;
const ALREADY_REQUESTED = "error.email_already_requested";

type ValidationCode = Pick<User, "validationToken" | "validationRequestedAt">;

export function hasLiveValidationCode(user: User): boolean {
  return (
    !!user.validationToken &&
    !!user.validationRequestedAt &&
    Date.now() - user.validationRequestedAt.getTime() <
      getAuthConfig().emailValidationTokenLifetime
  );
}

/**
 * Replaces the validation code the account stores, and the wait it started, by
 * `next`, unless the stored code is no longer `current`.
 *
 * @returns Whether the code was replaced
 */
async function replaceValidationCode(
  userModel: UserModel,
  userId: string,
  current: string | null,
  next: ValidationCode,
): Promise<boolean> {
  const replaced = await userModel.table
    .getAll(userId)
    .filter((row) => row.key("validationToken").default(null).eq(current))
    .update(next)
    .run();
  return replaced > 0;
}

/**
 * Emails the user a new validation code, at most once a minute. The code and
 * the start of the wait are stored before the send, so one of several requests
 * made at once sends. A failed send throws, and puts back the previous code
 * and its wait.
 */
export async function requestEmailVerification(
  userModel: UserModel,
  user: User,
): Promise<void> {
  const config = getAuthConfig();
  assert(config.mustValidateEmail, 400, "error.email_validation_disabled");

  assert(!user.isValidated, 400, "error.email_already_validated");
  if (user.validationRequestedAt) {
    assert(
      Date.now() - user.validationRequestedAt.getTime() >
        EMAIL_VERIFICATION_RATE_LIMIT_MS,
      400,
      ALREADY_REQUESTED,
    );
  }

  const previous: ValidationCode = {
    validationToken: user.validationToken ?? null,
    validationRequestedAt: user.validationRequestedAt ?? null,
  };
  const validationToken = randomstring.generate({
    length: 6,
    capitalization: "uppercase",
  });
  const issued: ValidationCode = {
    validationToken,
    validationRequestedAt: new Date(),
  };
  const isFirst = await replaceValidationCode(
    userModel,
    user._id,
    previous.validationToken,
    issued,
  );
  assert(isFirst, 400, ALREADY_REQUESTED);
  Object.assign(user, issued);
  try {
    await sendEmailValidationEmail(user);
  } catch (error) {
    await replaceValidationCode(userModel, user._id, validationToken, previous);
    throw error;
  }
}
