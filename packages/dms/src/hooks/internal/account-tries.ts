import { assert } from "@antelopejs/interface-api-util";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { SignInAttemptsModel } from "../../db/models";
import type { AccountTryKind } from "../../types";
import { notifyTwoFactorLockout } from "../../utils";
import { ATTEMPT_RETENTION_MS } from "./sign-in-monitor";

const HTTP_TOO_MANY_REQUESTS = 429;
const MS_PER_MINUTE = 60 * 1000;

/** The tries of one kind an account may take within a window. */
export interface TryBudget {
  kind: AccountTryKind;
  limit: number;
  windowMs: number;
  /** What the 429 answers once they are used up. */
  message: string;
}

/**
 * The two-factor codes one account may take, at sign-in across all its
 * challenges and on the Security page together. The window is longer than the
 * password throttle's, since whoever reaches this step knows the password or
 * holds a session.
 */
export const TWO_FACTOR_TRIES: TryBudget = {
  kind: "two_factor",
  limit: 10,
  windowMs: 60 * MS_PER_MINUTE,
  message: "error.too_many_2fa_attempts_account",
};

function assertTriesLeft(budget: TryBudget, tries: number): void {
  assert(tries <= budget.limit, HTTP_TOO_MANY_REQUESTS, budget.message);
}

/**
 * Counts a try against the account, before what was typed is checked: past the
 * budget every try is refused with 429, the right one included. The caller
 * forgets the count once the right one is given.
 *
 * @returns The tries within the window, this one included
 */
export async function claimAccountTry(
  userId: string,
  budget: TryBudget,
  now: Date,
): Promise<number> {
  const { kind, windowMs } = budget;
  const attempts = GetModel(SignInAttemptsModel);
  const since = new Date(now.getTime() - windowMs);
  const triesSoFar = await attempts.countAccountTries(userId, kind, since);
  assertTriesLeft(budget, triesSoFar + 1);
  const tries = await attempts.recordAccountTry(userId, kind, since, now);
  await attempts.pruneBefore(
    userId,
    new Date(now.getTime() - ATTEMPT_RETENTION_MS),
  );
  assertTriesLeft(budget, tries);
  return tries;
}

/** Warns the account's owner, once per window, that its two-factor codes are refused. */
export async function warnOfTwoFactorLockout(
  userId: string,
  now: Date,
): Promise<void> {
  const { limit, windowMs } = TWO_FACTOR_TRIES;
  const attempts = GetModel(SignInAttemptsModel);
  const since = new Date(now.getTime() - windowMs);
  const oldest = await attempts.oldestTwoFactorAttempt(userId, since);
  if (oldest === undefined) return;
  if (!(await attempts.claimTwoFactorAlert(userId, oldest, since, now))) return;
  await notifyTwoFactorLockout(
    userId,
    { count: limit, windowMinutes: windowMs / MS_PER_MINUTE },
    oldest,
  );
}
