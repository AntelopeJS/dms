import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Logging } from "@antelopejs/interface-core/logging";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { normalizeEmail } from "@antelopejs/interface-dms/auth/db";
import { SignInAttemptsModel } from "../db/models";
import type { AccountTurn } from "../types";

const POLL_MS = 25;
/** How long a turn is watched, unchanged, before it is taken over. */
const TURN_MS = 10_000;

/** A turn cut by a crash stays the same, so it does not block the next write. */
async function waitForTurn(
  attempts: SignInAttemptsModel,
  turn: AccountTurn,
  writeId: string,
): Promise<void> {
  let watched: string | undefined;
  let since = performance.now();
  while (true) {
    const current = await attempts.turnHolder(turn);
    if (current !== watched) {
      watched = current;
      since = performance.now();
    }
    const isFree =
      current === undefined || performance.now() - since >= TURN_MS;
    if (isFree && (await attempts.takeTurn(turn, writeId, current, new Date())))
      return;
    await delay(POLL_MS);
  }
}

/** Runs one write at a time per `turn`, across instances. */
async function inTurn<T>(
  turn: AccountTurn,
  write: () => Promise<T>,
): Promise<T> {
  const attempts = GetModel(SignInAttemptsModel);
  const writeId = randomUUID();
  await waitForTurn(attempts, turn, writeId);
  try {
    return await write();
  } finally {
    await attempts.endTurn(turn, writeId).catch((error: unknown) => {
      Logging.Error(
        `[DMS] an account's "${turn.kind}" turn could not end; the next write waits ${TURN_MS} ms for it:`,
        error,
      );
    });
  }
}

/**
 * Runs one write that gives an account an address at a time per address: the
 * account `write` looks up by it, and finds or not, stays as found until
 * `write` stored its own. Nothing in the database refuses a second account on
 * an address.
 */
export function inAddressTurn<T>(
  address: string,
  write: () => Promise<T>,
): Promise<T> {
  return inTurn({ kind: "address", key: normalizeEmail(address) }, write);
}

/**
 * Runs one change of an account's two-factor methods at a time: `write` stores
 * the whole list it read.
 */
export function inTwoFactorTurn<T>(
  userId: string,
  write: () => Promise<T>,
): Promise<T> {
  return inTurn({ kind: "two-factor", key: userId }, write);
}
