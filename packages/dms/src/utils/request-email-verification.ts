import { assert } from "@antelopejs/interface-api-util";
import { sendEmailValidationEmail } from "@antelopejs/interface-dms/auth";
import type { User, UserModel } from "@antelopejs/interface-dms/auth/db";
import randomstring from "randomstring";
import { getAuthConfig } from "../config";
import { writeUser } from "./user-writes";

const EMAIL_VERIFICATION_RATE_LIMIT_MS = 60 * 1000;

export function hasLiveValidationCode(user: User): boolean {
  return (
    !!user.validationToken &&
    !!user.validationRequestedAt &&
    Date.now() - user.validationRequestedAt.getTime() <
      getAuthConfig().emailValidationTokenLifetime
  );
}

/**
 * Emails the user a new validation code, at most once a minute. A failed send
 * throws, and puts back the previous code and its wait.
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
      "error.email_already_requested",
    );
  }

  const previous = {
    validationToken: user.validationToken ?? null,
    validationRequestedAt: user.validationRequestedAt ?? null,
  };
  const validationToken = randomstring.generate({
    length: 6,
    capitalization: "uppercase",
  });
  await writeUser(userModel, user, {
    validationToken,
    validationRequestedAt: new Date(),
  });
  try {
    await sendEmailValidationEmail(user);
  } catch (error) {
    await userModel.table
      .getAll(user._id)
      .filter((row) => row.key("validationToken").eq(validationToken))
      .update(previous)
      .run();
    throw error;
  }
}
