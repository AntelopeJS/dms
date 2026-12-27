import { assert } from "@antelopejs/interface-api-util";
import type { User, UserModel } from "@antelopejs/interface-dms/auth/db";
import randomstring from "randomstring";
import { getAuthConfig } from "../../config";
import { hashesMatch } from "../../utils";

const HTTP_BAD_REQUEST = 400;
const INVALID_CODE_MESSAGE = "error.invalid_or_expired_token";
const RESET_CODE_LENGTH = 10;
/** Capital letters and digits, without the ones read for another (0, 1, I, O). */
const RESET_CODE_CHARACTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_SEPARATORS = /[\s-]/g;

interface UserWithResetCode extends User {
  forgotPasswordToken: string;
  forgotPasswordRequestedAt: Date;
}

/**
 * A fresh password-reset code, one of 32^10 (about 10^15). That number alone
 * is what keeps it from being guessed while it lives, so no wrong try ever
 * has to withdraw it from the person it was sent to.
 */
export function generateResetCode(): string {
  return randomstring.generate({
    length: RESET_CODE_LENGTH,
    charset: RESET_CODE_CHARACTERS,
  });
}

/**
 * Whether the account holds a reset code younger than `maxAge`. A shorter code
 * than {@link generateResetCode} gives could be guessed, and is never live.
 */
export function hasLiveResetCode(
  user: User | undefined,
  now: number,
  maxAge = getAuthConfig().passwordRecoverTokenLifetime,
): user is UserWithResetCode {
  return (
    !!user?.forgotPasswordToken &&
    user.forgotPasswordToken.length >= RESET_CODE_LENGTH &&
    !!user.forgotPasswordRequestedAt &&
    now - user.forgotPasswordRequestedAt.getTime() < maxAge
  );
}

function normalizeResetCode(code: string): string {
  return code.replaceAll(CODE_SEPARATORS, "").toUpperCase();
}

/**
 * Checks the password-reset code sent to `email`. An unknown address and a
 * wrong or expired code get the same refusal, so it tells nothing of which
 * accounts exist. A wrong code changes nothing: the right one still works.
 *
 * @param userModel Model the account is read from
 * @param email The address the code was requested for
 * @param code The code as typed
 * @returns The account the code belongs to
 */
export async function assertResetCode(
  userModel: UserModel,
  email: string,
  code: string,
): Promise<User> {
  const user = await userModel.getByEmail(email);
  assert(
    hasLiveResetCode(user, Date.now()) &&
      hashesMatch(normalizeResetCode(code), user.forgotPasswordToken),
    HTTP_BAD_REQUEST,
    INVALID_CODE_MESSAGE,
  );
  return user;
}
