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

type HolderState = "running" | "stopped" | "undecided";

/**
 * Judges processes by their rows: stopped once the row stays unchanged for its
 * `staleAfterMs`, running when it changed or is missing. A judge kept across
 * calls watches a row that changed again from its new revision.
 *
 * @internal
 */
export function holderJudge(): (holder: string) => Promise<HolderState> {
  const model = GetModel(LifecycleHolderModel);
  const firstReads = new Map<
    string,
    { revision: string; answeredAt: number }
  >();
  return async (holder) => {
    const askedAt = performance.now();
    const row = await model.get(holder);
    if (!row) return "running";
    const first = firstReads.get(holder);
    if (first?.revision !== row.revision) {
      firstReads.set(holder, {
        revision: row.revision,
        answeredAt: performance.now(),
      });
      return first ? "running" : "undecided";
    }
    return askedAt - first.answeredAt < row.staleAfterMs
      ? "undecided"
      : "stopped";
  };
}

/**
 * Waits until every process of `holders` is seen to have stopped. False as soon
 * as one counts as running, or once `signal` aborts.
 *
 * @internal
 */
export async function haveStopped(
  holders: readonly string[],
  signal?: AbortSignal,
): Promise<boolean> {
  const judge = holderJudge();
  for (;;) {
    let waiting = false;
    for (const holder of holders) {
      const state = await judge(holder);
      if (state === "running") return false;
      waiting ||= state === "undecided";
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

/** @internal */
export async function retireEachStoppedAttempt(
  model: TenantLifecycleModel,
  tenantId: string,
): Promise<void> {
  const judge = holderJudge();
  const { activeAttemptIds } = await model.state(tenantId);
  let watched = activeAttemptIds.flatMap((id) => {
    const holder = otherHolderOf(id);
    return holder ? { id, holder } : [];
  });
  while (watched.length > 0) {
    const undecided: typeof watched = [];
    for (const attempt of watched) {
      const state = await judge(attempt.holder);
      if (state === "stopped") await model.finish(tenantId, attempt.id);
      if (state === "undecided") undecided.push(attempt);
    }
    if (undecided.length === 0) return;
    await delay(POLL_MS);
    const open = new Set((await model.state(tenantId)).activeAttemptIds);
    watched = undecided.filter(({ id }) => open.has(id));
  }
}
