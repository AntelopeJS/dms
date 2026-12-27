import { createHash } from "node:crypto";
import { assert } from "@antelopejs/interface-api-util";
import { send2FAEmail } from "@antelopejs/interface-dms/auth";
import type { User, UserModel } from "@antelopejs/interface-dms/auth/db";
import { generateCode as generateTotpCode } from "2fa";
import {
  TWO_FACTOR_EMAIL_CODE_LIFETIME_MS,
  TWO_FACTOR_RATE_LIMIT_MS,
} from "./auth-constants";
import { generateCode, hashCode, hashesMatch } from "./one-time-code";

export type TwoFactorMethod = "totp" | "email";

/** The code last emailed, hashed, and when it was asked for. */
type EmailCode = Pick<
  User,
  "twoFactorEmailCode" | "twoFactorEmailCodeRequestedAt"
>;

const HTTP_TOO_MANY_REQUESTS = 429;
const MS_PER_SECOND = 1000;
/** Lifetime of an authenticator code, as the `2fa` package counts it. */
const TOTP_STEP_SECONDS = 30;
/** Below any real step: an account that never had a code accepted. */
const NO_ACCEPTED_STEP = -1;

const msSince = (date: Date | null | undefined, now: number): number =>
  date ? now - new Date(date).getTime() : Number.POSITIVE_INFINITY;

/** Refuses a new emailed code within a minute of the previous one. */
export function assertEmailCodeNotRateLimited(
  user: User,
  now = Date.now(),
): void {
  const isRateLimited =
    msSince(user.twoFactorEmailCodeRequestedAt, now) < TWO_FACTOR_RATE_LIMIT_MS;
  assert(!isRateLimited, HTTP_TOO_MANY_REQUESTS, "error.rate_limited");
}

/**
 * Replaces the emailed code the account stores, and the wait it started, by
 * `next`, unless the stored code is no longer `current`.
 *
 * @returns Whether the code was replaced
 */
async function replaceEmailCode(
  userModel: UserModel,
  userId: string,
  current: string | null,
  next: EmailCode,
): Promise<boolean> {
  const replaced = await userModel.table
    .getAll(userId)
    .filter((row) => row.key("twoFactorEmailCode").default(null).eq(current))
    .update(next)
    .run();
  return replaced > 0;
}

/**
 * Emails the user a new code, at most once a minute, and saves it hashed.
 * The code and the start of the wait are stored before the send, so one of
 * several requests made at once sends. A failed send throws, and puts back the
 * previous code and its wait.
 */
export async function sendNewEmailCode(
  userModel: UserModel,
  user: User,
  now = Date.now(),
): Promise<void> {
  assertEmailCodeNotRateLimited(user, now);
  const code = generateCode();
  const previous: EmailCode = {
    twoFactorEmailCode: user.twoFactorEmailCode ?? null,
    twoFactorEmailCodeRequestedAt: user.twoFactorEmailCodeRequestedAt ?? null,
  };
  const codeHash = hashCode(user._id, code);
  const issued: EmailCode = {
    twoFactorEmailCode: codeHash,
    twoFactorEmailCodeRequestedAt: new Date(now),
  };
  const isFirst = await replaceEmailCode(
    userModel,
    user._id,
    previous.twoFactorEmailCode,
    issued,
  );
  assert(isFirst, HTTP_TOO_MANY_REQUESTS, "error.rate_limited");
  try {
    await send2FAEmail(user, code);
  } catch (error) {
    await replaceEmailCode(userModel, user._id, codeHash, previous);
    throw error;
  }
  Object.assign(user, issued);
}

export function isEmailCodeExpired(user: User, now = Date.now()): boolean {
  return (
    msSince(user.twoFactorEmailCodeRequestedAt, now) >
    TWO_FACTOR_EMAIL_CODE_LIFETIME_MS
  );
}

/** Whether `code` is the one last emailed, compared in constant time. */
export function emailCodeMatches(user: User, code: string): boolean {
  return (
    !!user.twoFactorEmailCode &&
    hashesMatch(user.twoFactorEmailCode, hashCode(user._id, code))
  );
}

/**
 * Uses up the emailed code when `code` is the one the account still stores:
 * of two requests giving it at once, one passes.
 *
 * @returns Whether the code was accepted
 */
export async function acceptEmailCode(
  userModel: UserModel,
  user: User,
  code: string,
): Promise<boolean> {
  if (isEmailCodeExpired(user) || !emailCodeMatches(user, code)) return false;
  const used = {
    twoFactorEmailCode: null,
    twoFactorEmailCodeRequestedAt: null,
  };
  const claimed = await userModel.table
    .getAll(user._id)
    .filter((row) => row.key("twoFactorEmailCode").eq(user.twoFactorEmailCode))
    .update(used)
    .run();
  if (claimed === 0) return false;
  Object.assign(user, used);
  return true;
}

/**
 * Uses up a backup code the account still holds, and leaves the others as the
 * row stores them.
 *
 * @returns Whether the code was accepted
 */
export async function acceptBackupCode(
  userModel: UserModel,
  user: User,
  code: string,
): Promise<boolean> {
  const codeHash = createHash("sha256").update(code).digest("hex");
  if (!user.twoFactorBackupCodes.includes(codeHash)) return false;
  const claimed = await userModel.table
    .getAll(user._id)
    .filter((row) => row.key("twoFactorBackupCodes").includes(codeHash))
    .update((row) => ({
      twoFactorBackupCodes: row
        .key("twoFactorBackupCodes")
        .filter((stored) => stored.ne(codeHash)),
    }))
    .run();
  if (claimed === 0) return false;
  user.twoFactorBackupCodes = user.twoFactorBackupCodes.filter(
    (stored) => stored !== codeHash,
  );
  return true;
}

/** The time step an authenticator app shows a code for at `now`. */
export function totpStepAt(now: number): number {
  return Math.floor(now / MS_PER_SECOND / TOTP_STEP_SECONDS);
}

/** The step `now` falls in, when `code` is the one `secret` gives for it. */
export function matchingTotpStep(
  secret: string,
  code: string,
  now = Date.now(),
): number | undefined {
  const step = totpStepAt(now);
  return generateTotpCode(secret, step) === code ? step : undefined;
}

/**
 * Accepts an authenticator code at most once: its time step must be later
 * than the last one accepted. The step is claimed by one conditional update,
 * so two requests racing with the same code, on any instance, cannot both
 * pass.
 *
 * @param secret The enrolled key the code must come from
 * @returns Whether the code was accepted
 */
export async function acceptTotpCode(
  userModel: UserModel,
  user: User,
  secret: string,
  code: string,
  now = Date.now(),
): Promise<boolean> {
  const step = matchingTotpStep(secret, code, now);
  if (step === undefined) return false;
  const claimed = await userModel.table
    .getAll(user._id)
    .filter((row) =>
      row.key("twoFactorTotpLastStep").default(NO_ACCEPTED_STEP).lt(step),
    )
    .update({ twoFactorTotpLastStep: step })
    .run();
  if (claimed === 0) return false;
  user.twoFactorTotpLastStep = step;
  return true;
}

const CODE_VERIFIERS: Record<
  TwoFactorMethod,
  (userModel: UserModel, user: User, code: string) => Promise<boolean>
> = {
  totp: async (userModel, user, code) =>
    !!user.twoFactorSecret &&
    (await acceptTotpCode(userModel, user, user.twoFactorSecret, code)),
  email: acceptEmailCode,
};

/**
 * Refuses a stored method name no verifier handles, with the TypeError that
 * calling its missing verifier throws.
 */
export function assertTwoFactorMethod(
  method: string,
): asserts method is TwoFactorMethod {
  if (!Object.hasOwn(CODE_VERIFIERS, method)) {
    throw new TypeError("CODE_VERIFIERS[method] is not a function");
  }
}

/**
 * Checks a code from one of the user's methods. A code that passes is used
 * up at once.
 */
export function verifyTwoFactorCode(
  userModel: UserModel,
  user: User,
  method: TwoFactorMethod,
  code: string,
): Promise<boolean> {
  return CODE_VERIFIERS[method](userModel, user, code);
}
