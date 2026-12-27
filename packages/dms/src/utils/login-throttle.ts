import { assert } from "@antelopejs/interface-api-util";
import { AttemptLimiter } from "./attempt-limiter";
import { clientNetwork } from "./client-ip";

const HTTP_TOO_MANY_REQUESTS = 429;
const TOO_MANY_ATTEMPTS_MESSAGE = "error.too_many_sign_in_attempts";
/** The window sign-in tries are counted over. */
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
/** Wrong passwords one address (account) may take per window. */
export const FAILURES_PER_ACCOUNT = 10;
/** Failed sign-ins one client network may make per window, all accounts. */
const FAILURES_PER_CLIENT = 50;
const MAX_TRACKED_KEYS = 10_000;

const accountTries = new AttemptLimiter(
  FAILURES_PER_ACCOUNT,
  LOGIN_WINDOW_MS,
  MAX_TRACKED_KEYS,
);
const clientTries = new AttemptLimiter(
  FAILURES_PER_CLIENT,
  LOGIN_WINDOW_MS,
  MAX_TRACKED_KEYS,
);
const deviceTries = new AttemptLimiter(
  FAILURES_PER_ACCOUNT,
  LOGIN_WINDOW_MS,
  MAX_TRACKED_KEYS,
);

/** Who tries a password, and on which account. */
export interface LoginAttempt {
  /** The normalized address typed. */
  email: string;
  /** The client address, empty when unknown. */
  ip: string;
  /** The device, when it signed in to this account before. */
  deviceId?: string;
}

/**
 * Takes one sign-in try, before any password is checked, so that tries made
 * at once share one budget. Refuses it once the budget is spent, whatever the
 * password.
 *
 * A device that signed in to the account before spends its own budget. All
 * the others share the account's, and their client network's: whoever spends
 * those blocks no device the account knows.
 *
 * @returns Ends the count: call it once the password proved right
 * @throws HTTPResult(429) when no try is left
 */
export function takeLoginTry(
  { email, ip, deviceId }: LoginAttempt,
  now = Date.now(),
): () => void {
  if (deviceId !== undefined) {
    assertAllowed(!deviceTries.isBlocked(deviceId, now));
    deviceTries.take(deviceId, now);
    return () => deviceTries.reset(deviceId);
  }
  const client = clientNetwork(ip);
  assertAllowed(
    !accountTries.isBlocked(email, now) &&
      (client === "" || !clientTries.isBlocked(client, now)),
  );
  accountTries.take(email, now);
  if (client !== "") clientTries.take(client, now);
  return () => {
    accountTries.reset(email);
    if (client !== "") clientTries.giveBack(client);
  };
}

function assertAllowed(isAllowed: boolean): void {
  assert(isAllowed, HTTP_TOO_MANY_REQUESTS, TOO_MANY_ATTEMPTS_MESSAGE);
}
