import { assert } from "@antelopejs/interface-api-util";
import { GetModel } from "@antelopejs/interface-database-decorators";
import type { User, UserModel } from "@antelopejs/interface-dms/auth/db";
import { SignInAttemptsModel } from "../../../db/models";
import { FAILURES_PER_ACCOUNT, LOGIN_WINDOW_MS } from "../../../utils";
import { claimAccountTry, type TryBudget } from "../../../hooks";

const HTTP_BAD_REQUEST = 400;

const INVALID_CURRENT_PASSWORD = "error.invalid_current_password";

const CURRENT_PASSWORD_TRIES: TryBudget = {
  kind: "current_password",
  limit: FAILURES_PER_ACCOUNT,
  windowMs: LOGIN_WINDOW_MS,
  message: "error.too_many_current_password_attempts",
};

export async function hasPassword(user: User): Promise<boolean> {
  if (!user.password) return false;
  const isHashOfNull = await user.testHashAsync("password", null);
  return !isHashOfNull;
}

async function assertPasswordOf(
  stored: User,
  password: string | undefined,
  now: Date,
): Promise<void> {
  assert(password, HTTP_BAD_REQUEST, INVALID_CURRENT_PASSWORD);
  await claimAccountTry(stored._id, CURRENT_PASSWORD_TRIES, now);
  assert(
    await stored.testHashAsync("password", password),
    HTTP_BAD_REQUEST,
    INVALID_CURRENT_PASSWORD,
  );
  await GetModel(SignInAttemptsModel).forgetAccountTries(
    stored._id,
    CURRENT_PASSWORD_TRIES.kind,
  );
}

/**
 * Proves the caller knows the account password. The stored row is re-read:
 * the guard's copy may predate a change made by another session. Every check
 * counts against the account: past the sign-in form's number of tries within
 * its window, every check is refused with 429, the right password included,
 * and the right password forgets the count.
 *
 * @param userModel Model the account is read from
 * @param user The signed-in user
 * @param password Password typed by the user
 */
export async function assertCurrentPassword(
  userModel: UserModel,
  user: User,
  password: string | undefined,
  now = new Date(),
): Promise<void> {
  const stored = await userModel.get(user._id);
  assert(
    stored && (await hasPassword(stored)),
    HTTP_BAD_REQUEST,
    "error.password_not_set",
  );
  await assertPasswordOf(stored, password, now);
}

/**
 * {@link assertCurrentPassword}, skipped for an account without a password
 * (single sign-on only): there is nothing to verify against.
 */
export async function assertCurrentPasswordIfSet(
  userModel: UserModel,
  user: User,
  password: string | undefined,
): Promise<void> {
  const stored = await userModel.get(user._id);
  if (!stored || !(await hasPassword(stored))) return;
  await assertPasswordOf(stored, password, new Date());
}
