import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { assert } from "@antelopejs/interface-api-util";
import { Logging } from "@antelopejs/interface-core/logging";
import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  type MembershipTurn,
  TenantLifecycleModel,
} from "../db/internal/tenantLifecycle.model";

const HTTP_CONFLICT = 409;
const POLL_MS = 25;
/** How long a turn is watched, unchanged, before it is taken over. */
const TURN_MS = 30_000;

/** What a write is refused with when it lost its turn before it wrote. */
const OVERTAKEN: Record<MembershipTurn, string> = {
  memberAddId: "$dms.refusals.tenant.member_add_overtaken",
  membershipEditId: "$dms.refusals.tenant.membership_edit_overtaken",
  ownerChangeId: "$dms.refusals.tenant.owner_change_overtaken",
};

/**
 * Waits for the turn of `writeId`. A turn that stays the same for
 * {@link TURN_MS} of the waiter's own time is taken over, so a write cut by a
 * crash does not block the workspace.
 */
async function waitForTurn(
  model: TenantLifecycleModel,
  tenantId: string,
  turn: MembershipTurn,
  writeId: string,
): Promise<void> {
  let watched: string | null = null;
  let since = performance.now();
  while (true) {
    const current = (await model.state(tenantId))[turn] ?? null;
    if (current !== watched) {
      watched = current;
      since = performance.now();
    }
    const isFree = current === null || performance.now() - since >= TURN_MS;
    if (isFree && (await model.takeTurn(tenantId, turn, writeId, current)))
      return;
    if (!isFree) await delay(POLL_MS);
  }
}

/**
 * Runs one write of a kind at a time per workspace, across instances: what
 * `check` reads holds until `write` stored its change. Neither starts another
 * write of the same kind in the same workspace: it would wait for this one.
 *
 * @param check Throws to refuse the write, and answers what `write` needs
 * @param write Stores the change
 * @returns What `write` returned
 * @throws HTTPResult 409 when `check` outlasted the turn and another write took it over
 */
async function inTurn<C, T>(
  tenantId: string,
  turn: MembershipTurn,
  check: () => Promise<C>,
  write: (checked: C) => Promise<T>,
): Promise<T> {
  const model = GetModel(TenantLifecycleModel, tenantId);
  const writeId = randomUUID();
  await waitForTurn(model, tenantId, turn, writeId);
  try {
    const checked = await check();
    const { [turn]: current } = await model.state(tenantId);
    assert(current === writeId, HTTP_CONFLICT, OVERTAKEN[turn]);
    return await write(checked);
  } finally {
    await model.endTurn(tenantId, turn, writeId).catch((error: unknown) => {
      Logging.Error(
        `[dms] the membership turn "${turn}" of "${tenantId}" could not end; the next write waits ${TURN_MS} ms for it:`,
        error,
      );
    });
  }
}

/**
 * Runs one addition of a member at a time per workspace, see {@link inTurn}.
 * `check` runs `Hook.MEMBER_BEING_ADDED`, so a handler never adds a member of
 * the same workspace.
 *
 * @internal
 */
export function inMemberAddTurn<T>(
  tenantId: string,
  check: () => Promise<void>,
  write: () => Promise<T>,
): Promise<T> {
  return inTurn(tenantId, "memberAddId", check, write);
}

/**
 * Runs one edit of a member or of a pending invitation at a time per
 * workspace, see {@link inTurn}: an edit writes back the row `read` answered,
 * and so does the reissue of an invitation.
 *
 * @internal
 */
export function inMembershipEditTurn<C, T>(
  tenantId: string,
  read: () => Promise<C>,
  write: (stored: C) => Promise<T>,
): Promise<T> {
  return inTurn(tenantId, "membershipEditId", read, write);
}

/**
 * Runs one removal of a member or change of an owner at a time per workspace,
 * see {@link inTurn}: of two owners who leave at once, the second one's check
 * finds the first one gone.
 *
 * @internal
 */
export function inOwnerChangeTurn<C, T>(
  tenantId: string,
  check: () => Promise<C>,
  write: (checked: C) => Promise<T>,
): Promise<T> {
  return inTurn(tenantId, "ownerChangeId", check, write);
}
