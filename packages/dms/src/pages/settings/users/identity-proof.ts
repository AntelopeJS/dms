import { assert } from "@antelopejs/interface-api-util";
import { GetModel } from "@antelopejs/interface-database-decorators";
import type { User, UserModel } from "@antelopejs/interface-dms/auth/db";
import { fireAndForget } from "@antelopejs/interface-dms/utils/fire-and-forget";
import { SignInAttemptsModel } from "../../../db/models";
import {
  claimAccountTry,
  TWO_FACTOR_TRIES,
  warnOfTwoFactorLockout,
} from "../../../hooks";
import {
  acceptBackupCode,
  acceptEmailCode,
  assertTwoFactorMethod,
  notifyBackupCodeUsed,
  verifyTwoFactorCode,
} from "../../../utils";
import type { IdentityProof } from "../../../validation";
import { assertCurrentPassword, hasPassword } from "./current-password";

const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
/** The page then asks for the code, and sends the same request with it. */
const PROOF_CODE_REQUIRED = "error.proof_code_required";

export const methodsOf = (user: User): string[] => user.twoFactorMethods || [];

/** Whether a code that proves the user can come by email. */
export const canEmailProof = async (user: User): Promise<boolean> =>
  methodsOf(user).includes("email") || (await provesByEmailedCode(user));

/** Whether the account has neither a password nor a second factor to ask for. */
export const provesByEmailedCode = async (user: User): Promise<boolean> =>
  methodsOf(user).length === 0 && !(await hasPassword(user));

/**
 * Checks the code that proves a signed-in user holds a second factor. It counts
 * with the codes given at sign-in: past the account's budget every code is
 * refused with 429, and the wrong code that fills it warns the owner. A right
 * code forgets the count.
 *
 * @param isRight Checks the code, once a try is left for it
 */
export async function assertSecondFactor(
  user: User,
  isRight: () => Promise<boolean>,
  now = new Date(),
): Promise<void> {
  const tries = await claimAccountTry(user._id, TWO_FACTOR_TRIES, now);
  const isAccepted = await isRight();
  if (!isAccepted && tries >= TWO_FACTOR_TRIES.limit) {
    fireAndForget(
      warnOfTwoFactorLockout(user._id, now),
      "two-factor lockout notification",
    );
  }
  assert(isAccepted, HTTP_UNAUTHORIZED, "error.invalid_2fa_code");
  await GetModel(SignInAttemptsModel).forgetAccountTries(
    user._id,
    TWO_FACTOR_TRIES.kind,
  );
}

/** Whether `code` is one of `methods`, used up when it is. */
export async function isCodeOfAny(
  methods: string[],
  userModel: UserModel,
  user: User,
  code: string,
): Promise<boolean> {
  for (const method of methods) {
    assertTwoFactorMethod(method);
    if (await verifyTwoFactorCode(userModel, user, method, code)) return true;
  }
  return false;
}

/** Whether `code` is a backup code, used up and told to the owner when it is. */
async function isBackupCode(
  userModel: UserModel,
  user: User,
  code: string,
): Promise<boolean> {
  if (!(await acceptBackupCode(userModel, user, code))) return false;
  fireAndForget(
    notifyBackupCodeUsed(user._id, user.twoFactorBackupCodes.length),
    "backup code used notification",
  );
  return true;
}

/**
 * Proves that whoever holds the session holds the account too, before a change
 * that outlives the session. An account with a password gives it. One without,
 * which signs in through a provider alone, gives a code: of its second factor,
 * or else one emailed to its address. A backup code stands for a second factor,
 * as it does at sign-in, so a lost authenticator can be replaced. The code is
 * asked for once the password is right, with `error.proof_code_required`.
 *
 * @param factors Second factors the change replaces: a code of one of them is
 * then needed besides the password
 */
export async function proveIdentity(
  userModel: UserModel,
  user: User,
  { currentPassword, code }: IdentityProof,
  factors: string[] = [],
): Promise<void> {
  const stored = await userModel.get(user._id);
  const givesPassword = !!stored && (await hasPassword(stored));
  if (stored && givesPassword)
    await assertCurrentPassword(stored, currentPassword);
  if (givesPassword && factors.length === 0) return;
  const accepted = factors.length > 0 ? factors : methodsOf(user);
  assert(code, HTTP_BAD_REQUEST, PROOF_CODE_REQUIRED);
  await assertSecondFactor(user, async () =>
    accepted.length > 0
      ? (await isCodeOfAny(accepted, userModel, user, code)) ||
        (await isBackupCode(userModel, user, code))
      : acceptEmailCode(userModel, user, code),
  );
}
