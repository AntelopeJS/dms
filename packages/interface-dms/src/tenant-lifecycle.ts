import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Logging } from "@antelopejs/interface-core/logging";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { TenantLifecycleModel } from "./db/internal/tenantLifecycle.model";
import {
  heldAttemptId,
  retireEachStoppedAttempt,
  retireStoppedAttempts,
} from "./internal/stopped-holders";
import { isFunction, isObject } from "./utils/internal/type-check";
import { brandClass } from "./utils/internal/brand";

const HTTP_CLIENT_ERROR_MIN = 400;
const HTTP_SERVER_ERROR_MIN = 500;
const RELEASE_ATTEMPTS = 3;
const RELEASE_BACKOFF_MS = 200;

/**
 * Whether a status is an HTTP 4xx: a refusal on purpose, a decision rather
 * than an effect whose outcome is unknown.
 */
function isClientErrorStatus(status: number): boolean {
  return status >= HTTP_CLIENT_ERROR_MIN && status < HTTP_SERVER_ERROR_MIN;
}

/**
 * The release of an invocation that finished or refused failed on every try.
 * Its admission stays, so the deletion of `tenantId` is blocked until
 * {@link releaseTenantLifecycleAttempt} retires `attemptId`. The `cause` is the
 * failure of the last try.
 */
export class TenantLifecycleReleaseError extends Error {
  readonly tenantId: string;
  readonly attemptId: string;

  constructor(tenantId: string, attemptId: string, cause: unknown) {
    super(
      `Tenant lifecycle release of attempt '${attemptId}' failed ${RELEASE_ATTEMPTS} times; deletion of tenant '${tenantId}' stays blocked until releaseTenantLifecycleAttempt('${tenantId}', '${attemptId}') succeeds`,
      { cause },
    );
    this.name = "TenantLifecycleReleaseError";
    this.tenantId = tenantId;
    this.attemptId = attemptId;
  }
}

/**
 * Whether `value` is a {@link TenantLifecycleReleaseError}, including one built by another copy of this package,
 * where `instanceof` answers false.
 */
export const IsTenantLifecycleReleaseError = brandClass(
  TenantLifecycleReleaseError,
  "TenantLifecycleReleaseError",
);

/**
 * Releases the admission of an invocation whose effects are all known: it
 * finished, or it refused on purpose. Releasing is idempotent, so a failed
 * release is tried again after a pause that doubles each time, which rides out
 * a short outage. When every try fails, the failure is logged and returned,
 * never swallowed.
 */
async function releaseAttempt(
  model: TenantLifecycleModel,
  tenantId: string,
  attemptId: string,
): Promise<TenantLifecycleReleaseError | undefined> {
  let failure: unknown;
  for (let attempt = 0; attempt < RELEASE_ATTEMPTS; attempt++) {
    if (attempt > 0) await delay(RELEASE_BACKOFF_MS * 2 ** (attempt - 1));
    try {
      await model.finish(tenantId, attemptId);
      return undefined;
    } catch (releaseFailure) {
      failure = releaseFailure;
    }
  }
  const error = new TenantLifecycleReleaseError(tenantId, attemptId, failure);
  Logging.Error(error.message, failure);
  return error;
}

/**
 * Admits one invocation. Work must await every producer effect and start no
 * detached writer. Failure retains its admission; an independent replay must
 * never retire this invocation's identity. Each call takes its own admission,
 * so work never calls this again for the same tenant.
 *
 * While a barrier is held, the call rejects with an `HTTPResult` 409
 * (`$dms.refusals.tenant.admission_paused`) and may be tried again once the
 * barrier is released. Once admission is closed, it rejects with an `Error`.
 * Neither runs `work` or keeps an admission.
 *
 * A success, and a deliberate refusal (an HTTP 4xx), are the exceptions: work
 * that awaits every effect has none left in flight once it finishes or
 * refuses, so keeping the admission would only block the tenant's deletion
 * forever. The release is tried {@link RELEASE_ATTEMPTS} times, with a pause of
 * 200 ms, then 400 ms, between tries. If every try fails, the admission stays,
 * the failure is logged and the call rejects, so the blocked deletion is
 * reported instead of hidden: with an `AggregateError` of the refusal and a
 * {@link TenantLifecycleReleaseError} after a refusal, with the
 * {@link TenantLifecycleReleaseError} after a success.
 *
 * A refusal is read by shape, not `instanceof`, because it can come from
 * another module's copy of the API interface (a dms-saas seat limit raised
 * from a hook, for instance).
 */
export async function runTenantLifecycleOperation<T>(
  tenantId: string,
  work: () => Promise<T>,
): Promise<T> {
  const model = GetModel(TenantLifecycleModel, tenantId);
  const attemptId = heldAttemptId(randomUUID());
  await model.admit(tenantId, attemptId);
  let result: T;
  try {
    result = await work();
  } catch (error) {
    const getStatus =
      ((isObject(error) && error !== null) || isFunction(error)) &&
      "getStatus" in error
        ? error.getStatus
        : undefined;
    if (
      isFunction(getStatus) &&
      isClientErrorStatus(Number(getStatus.call(error)))
    ) {
      const releaseFailure = await releaseAttempt(model, tenantId, attemptId);
      if (releaseFailure) {
        throw new AggregateError(
          [error, releaseFailure],
          `Tenant lifecycle admission of tenant '${tenantId}' refused the work but could not release attempt '${attemptId}'; deletion of this tenant stays blocked`,
        );
      }
    }
    throw error;
  }
  const releaseFailure = await releaseAttempt(model, tenantId, attemptId);
  if (releaseFailure) throw releaseFailure;
  return result;
}

/**
 * Retires one admission by hand: the operator path for a deletion that
 * {@link closeTenantLifecycleAdmission} reports blocked.
 *
 * Call it with the `tenantId` and `attemptId` of a
 * {@link TenantLifecycleReleaseError} once the database answers again. That
 * invocation finished or refused, so none of its effects is in flight. Any
 * other attempt that {@link observeTenantLifecycle} lists retains its admission
 * because its effects may be indeterminate: retire it only after confirming
 * that its work left no write in flight, since deletion may then overtake it.
 * {@link closeTenantLifecycleAdmission} and
 * {@link retireStoppedTenantLifecycleAttempts} retire those of a process that
 * stopped.
 *
 * Resolves true when it retired the admission. Resolves false, and writes
 * nothing, when the tenant holds no such admission: the attempt was already
 * retired, or an id is wrong. Never call it from a
 * `runTenantLifecycleOperation` callback or on a timer.
 */
export async function releaseTenantLifecycleAttempt(
  tenantId: string,
  attemptId: string,
): Promise<boolean> {
  return GetModel(TenantLifecycleModel, tenantId).finish(tenantId, attemptId);
}

/**
 * Must succeed before any destructive tenant phase. Closure is permanent;
 * rejection requires preserving data, never reopening.
 *
 * An admission of a process that runs rejects it. When every admission left was
 * taken by processes that stopped, such as a killed server, it waits until
 * each is seen to have stopped, a minute by default, then retires them. The
 * wait is the `provisioningLease.staleAfterMs` of the DMS config, and the call
 * rejects as soon as one of those processes shows that it runs. A process that
 * runs but cannot reach the database for that long counts as stopped, and a
 * write it sends afterwards can land after the deletion.
 *
 * An admission taken by a version of this package that did not name its process
 * is never retired here: use {@link releaseTenantLifecycleAttempt}.
 *
 * Keep the tenant's `tenant_lifecycle` and `invite_resolutions` rows after the
 * deletion. Without the first, admission opens again. Without the second, an
 * ended invitation can be decided again.
 */
export async function closeTenantLifecycleAdmission(
  tenantId: string,
): Promise<void> {
  const model = GetModel(TenantLifecycleModel, tenantId);
  try {
    await model.close(tenantId);
  } catch (blocked) {
    if (!(await retireStoppedAttempts(model, tenantId))) throw blocked;
    await model.close(tenantId);
  }
}

/**
 * Retires the admissions that stopped processes, such as a killed server, left
 * on a tenant that stays in use. It neither closes nor pauses admission.
 *
 * It looks only at the admissions open when it is called, and judges each on its
 * own. It retires one whose process shows no sign of running for its lease, a
 * minute by default. It leaves one of this process, of a process that runs, or
 * of a process it cannot tell stopped. It resolves at once when no other process
 * holds one, and stops watching one that is released.
 *
 * An admission can remain once it resolves, so observe the tenant before you
 * rely on there being none. It rejects when the database fails, and can then be
 * called again. A process that runs but cannot reach the database for its lease
 * counts as stopped, and a write it sends afterwards can still land.
 *
 * Call it before {@link pauseTenantLifecycleAdmission}: under a barrier, every
 * write is refused while it waits.
 */
export async function retireStoppedTenantLifecycleAttempts(
  tenantId: string,
): Promise<void> {
  await retireEachStoppedAttempt(
    GetModel(TenantLifecycleModel, tenantId),
    tenantId,
  );
}

/** A non-destructive snapshot; no attempt expires or is retired by observation. */
export interface TenantLifecycleObservation {
  /**
   * Changes with every admission, release, barrier and closure. Pass it to
   * {@link pauseTenantLifecycleAdmission} as `expectedRevision`.
   */
  revision: string;
  /** The barrier that refuses new work now, `null` when there is none. */
  barrierId: string | null;
  /**
   * The admissions still held: work that runs, and work that failed with
   * effects that may be indeterminate.
   */
  activeAttemptIds: string[];
  /** Whether the tenant refuses new work for good, ahead of its deletion. */
  closed: boolean;
}

/** Observe outside a producer callback: an initiator must not drain itself. */
export async function observeTenantLifecycle(
  tenantId: string,
): Promise<TenantLifecycleObservation> {
  const state = await GetModel(TenantLifecycleModel, tenantId).state(tenantId);
  return {
    revision: state.revision,
    barrierId: state.barrierId ?? null,
    activeAttemptIds: [...state.activeAttemptIds],
    closed: state.closed,
  };
}

/**
 * Publish a temporary barrier on the same CAS revision as producer admission.
 * Use a unique identity per phase, never reuse it. Observe the revision BEFORE
 * checking the durable business intent, then attempt this single CAS. After
 * acquisition recheck that intent; release if abandoned. False requires a new
 * observation and intent check, not a blind retry. Unknown outcomes throw.
 * Existing attempts keep running; only an empty observation while this barrier
 * remains owned permits inventory validation. No Stripe calls under a barrier.
 *
 * Resolves `false` when the revision moved, a barrier is held already or
 * admission is closed. An empty `barrierId` throws.
 *
 * A barrier has no time limit. When the process that holds it stopped, release
 * it with the `barrierId` that {@link observeTenantLifecycle} answers.
 */
export async function pauseTenantLifecycleAdmission(
  tenantId: string,
  barrierId: string,
  expectedRevision: string,
): Promise<boolean> {
  return GetModel(TenantLifecycleModel, tenantId).pause(
    tenantId,
    barrierId,
    expectedRevision,
  );
}

/**
 * Release this owner's barrier, or invalidate the revision when none is held.
 * The latter revokes a delayed acquisition after its business intent is aborted.
 * Never reopens permanent deletion closure or another owner's barrier (false).
 * Retains every active/uncertain attempt; timeout is not evidence of completion.
 * Publish pending policy before release so newly admitted producers read it.
 */
export async function resumeTenantLifecycleAdmission(
  tenantId: string,
  barrierId: string,
): Promise<boolean> {
  return GetModel(TenantLifecycleModel, tenantId).resume(tenantId, barrierId);
}
