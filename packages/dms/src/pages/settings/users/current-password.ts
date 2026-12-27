import { createHash } from "node:crypto";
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

const MAX_REMEMBERED_HASHES = 10_000;

const SCRYPT_HASH_PREFIX = "$scrypt$";

const isPasswordByHashDigest = new Map<string, Promise<boolean>>();

function digestOf(storedHash: string): string {
  return createHash("sha256").update(storedHash).digest("base64");
}

function remember(storedHash: string, isPassword: Promise<boolean>): void {
  if (!storedHash.startsWith(SCRYPT_HASH_PREFIX)) return;
  const digest = digestOf(storedHash);
  isPasswordByHashDigest.set(digest, isPassword);
  isPassword.catch(() => isPasswordByHashDigest.delete(digest));
  const [oldest] = isPasswordByHashDigest.keys();
  if (
    isPasswordByHashDigest.size > MAX_REMEMBERED_HASHES &&
    oldest !== undefined
  )
    isPasswordByHashDigest.delete(oldest);
}

/**
 * Whether the account has a password someone can know. A row written with
 * `password: null`, as a provider sign-up writes it, stores the hash of `null`.
 * Telling the two apart takes a whole password hash, so a stored scrypt hash is
 * tested once: it holds its own salt, which alone decides the answer with it. An
 * older hash is tested on every read, since its salt is elsewhere in the row.
 */
export async function hasPassword(user: User): Promise<boolean> {
  if (!user.password) return false;
  const known = isPasswordByHashDigest.get(digestOf(user.password));
  if (known) return known;
  const isPassword = user
    .testHashAsync("password", null)
    .then((isHashOfNull) => !isHashOfNull);
  remember(user.password, isPassword);
  return isPassword;
}

/**
 * Remembers that the account has a password, which {@link hasPassword} then
 * answers without a hash.
 *
 * @param user An account whose password was just proven, as it was read
 */
export function rememberProvenPassword(user: User): void {
  if (user.password) remember(user.password, Promise.resolve(true));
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
