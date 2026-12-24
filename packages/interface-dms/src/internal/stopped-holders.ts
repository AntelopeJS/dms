import { setTimeout as delay } from "node:timers/promises";
import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  LIFECYCLE_HOLDER_ID,
  LifecycleHolderModel,
} from "../db/internal/lifecycleHolder.model";
import type { TenantLifecycleModel } from "../db/internal/tenantLifecycle.model";

const POLL_MS = 250;
const SEPARATOR = ":";

/**
 * An attempt id of this process, which tells whose it is.
 *
 * @internal
 */
export function heldAttemptId(uuid: string): string {
  return `${LIFECYCLE_HOLDER_ID}${SEPARATOR}${uuid}`;
}

/**
 * The process that took `attemptId`, when another one than this did. An id
 * that names none was taken before processes named theirs.
 */
function otherHolderOf(attemptId: string): string | undefined {
  const [holder, attempt] = attemptId.split(SEPARATOR);
  return attempt && holder !== LIFECYCLE_HOLDER_ID ? holder : undefined;
}

/**
 * Waits until every process of `holders` is seen to have stopped: its row
 * unchanged for its `staleAfterMs`. False as soon as one shows it runs, or has
 * no row to show it with, or once `signal` aborts.
 *
 * @internal
 */
export async function haveStopped(
  holders: readonly string[],
  signal?: AbortSignal,
): Promise<boolean> {
  const model = GetModel(LifecycleHolderModel);
  const revisions = new Map<string, string>();
  const startedAt = performance.now();
  for (;;) {
    let waiting = false;
    for (const holder of holders) {
      const row = await model.get(holder);
      if (!row) return false;
      const seen = revisions.get(holder) ?? row.revision;
      if (seen !== row.revision) return false;
      revisions.set(holder, seen);
      waiting ||= performance.now() - startedAt < row.staleAfterMs;
    }
    if (!waiting) return true;
    await delay(POLL_MS);
    if (signal?.aborted) return false;
  }
}

/**
 * Retires the admissions of `tenantId` when the processes that took them all
 * stopped, so none of their effects is in flight. Admission must be closed or
 * paused: an admission taken meanwhile is left.
 *
 * @returns Whether it retired any
 * @internal
 */
export async function retireStoppedAttempts(
  model: TenantLifecycleModel,
  tenantId: string,
): Promise<boolean> {
  const { activeAttemptIds } = await model.state(tenantId);
  const holders = activeAttemptIds.flatMap((id) => otherHolderOf(id) ?? []);
  if (holders.length === 0 || holders.length < activeAttemptIds.length) {
    return false;
  }
  if (!(await haveStopped([...new Set(holders)]))) return false;
  for (const attemptId of activeAttemptIds) {
    await model.finish(tenantId, attemptId);
  }
  return true;
}
