import type { SignInAttemptKind } from "../types";

export const FAILED_SIGN_IN_THRESHOLD = 5;
export const FAILED_SIGN_IN_WINDOW_MS = 15 * 60 * 1000;

/** One stored attempt, as the decision reads it. */
export interface SignInAttemptRecord {
  _id: string;
  kind: SignInAttemptKind;
  createdAt: Date;
}

export interface FailedSignInDecision {
  /** Failed attempts within the window. */
  failures: number;
  /**
   * Identity of the burst to claim before alerting (its oldest attempt in the
   * window), or undefined when there is nothing to alert about: below the
   * threshold, or already alerted within the window.
   */
  alertKey?: string;
}

/** One alert per window, not one per attempt past the threshold. */
export function evaluateFailedSignIns(
  records: readonly SignInAttemptRecord[],
): FailedSignInDecision {
  const failures = records.filter((record) => record.kind === "failed");
  const isAlerted = records.some((record) => record.kind === "alerted");
  if (failures.length < FAILED_SIGN_IN_THRESHOLD || isAlerted) {
    return { failures: failures.length };
  }
  return { failures: failures.length, alertKey: failures[0]._id };
}
