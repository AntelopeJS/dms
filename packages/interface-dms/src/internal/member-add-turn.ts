import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { assert } from "@antelopejs/interface-api-util";
import { Logging } from "@antelopejs/interface-core/logging";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { TenantLifecycleModel } from "../db/internal/tenantLifecycle.model";

const HTTP_CONFLICT = 409;
const POLL_MS = 25;
/** How long a turn is watched, unchanged, before it is taken over. */
const TURN_MS = 30_000;

/**
 * What an addition is refused with when it lost its turn before its write.
 *
 * @internal
 */
export const MEMBER_ADD_OVERTAKEN = "$dms.refusals.tenant.member_add_overtaken";

/**
 * Waits for the turn of `addId`. A turn that stays the same for
 * {@link TURN_MS} of the waiter's own time is taken over, so an addition cut
 * by a crash does not block the workspace.
 */
async function waitForTurn(
  model: TenantLifecycleModel,
  tenantId: string,
  addId: string,
): Promise<void> {
  let watched: string | null = null;
  let since = performance.now();
  while (true) {
    const current = (await model.state(tenantId)).memberAddId ?? null;
    if (current !== watched) {
      watched = current;
      since = performance.now();
    }
    const isFree = current === null || performance.now() - since >= TURN_MS;
    if (isFree && (await model.takeMemberAdd(tenantId, addId, current))) return;
    if (!isFree) await delay(POLL_MS);
  }
}

/**
 * Runs one addition of a member at a time per workspace, across instances: what
 * `check` counts holds until `write` stored the member. `check` runs
 * `Hook.MEMBER_BEING_ADDED`, so a handler never adds a member of the same
 * workspace.
 *
 * @param check Throws to refuse the member
 * @param write Stores the member
 * @returns What `write` returned
 * @throws HTTPResult 409 when `check` outlasted the turn and another addition took it over
 *
 * @internal
 */
export async function inMemberAddTurn<T>(
  tenantId: string,
  check: () => Promise<void>,
  write: () => Promise<T>,
): Promise<T> {
  const model = GetModel(TenantLifecycleModel, tenantId);
  const addId = randomUUID();
  await waitForTurn(model, tenantId, addId);
  try {
    await check();
    const { memberAddId } = await model.state(tenantId);
    assert(memberAddId === addId, HTTP_CONFLICT, MEMBER_ADD_OVERTAKEN);
    return await write();
  } finally {
    await model.endMemberAdd(tenantId, addId).catch((error: unknown) => {
      Logging.Error(
        `[dms] the turn to add a member to "${tenantId}" could not end; the next addition waits ${TURN_MS} ms for it:`,
        error,
      );
    });
  }
}
