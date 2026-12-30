import {
  IsHTTPResult,
  runWithRequestPrincipal,
} from "@antelopejs/interface-api";
import { Logging } from "@antelopejs/interface-core/logging";
import { CROSS_INSTANCE } from "@antelopejs/interface-database";
import { GetModel } from "@antelopejs/interface-database-decorators";
import type { AuditSource } from "@antelopejs/interface-dms/audit-trail";
import { DefaultDataCompareTypes } from "@antelopejs/interface-dms/base/data-types/compare-types";
import { type User, UserModel } from "@antelopejs/interface-dms/auth/db";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { TenantMemberModel } from "@antelopejs/interface-dms/db";
import { ADMISSION_PAUSED } from "@antelopejs/interface-dms/db/internal/tenantLifecycle.model";
import {
  GetRegisteredHooks,
  Hook,
  type RegisteredHook,
  type UserDeletedHookPayload,
} from "@antelopejs/interface-dms/hooks";
import { fixedAuditPrincipal } from "@antelopejs/interface-dms/internal/audit-principal";
import { MILLISECONDS_PER_DAY } from "@antelopejs/interface-dms/utils/internal/time";
import { getUserErasureConfig } from "../config";
import {
  ERASED_AUDIT_ACTOR_ID,
  type ErasedMemberPrincipal,
  type PendingErasureHook,
  type UserErasure,
  UserErasureModel,
} from "../db";
import { eraseFromAuditTrails } from "./audit-trail-erasure";
import { addressesOf } from "./internal/invited-member";

/** The member as `AuditEventModel.eraseActor` leaves an event of theirs. */
const ERASED_MEMBER_SOURCE: AuditSource = {
  tenantId: DEFAULT_TENANT_ID,
  actor: { kind: "user", id: ERASED_AUDIT_ACTOR_ID, name: "" },
  origin: { surface: "dashboard" },
};

/** How many times a holder renews its hold before the hold would run out. */
const RENEWALS_PER_HOLD = 4;
const BACKOFF_FACTOR = 2;
const HTTP_SERVER_ERROR_MIN = 500;
/** How long after the request a deletion may still go on while the member is in a workspace. */
const RESUME_LIMIT_MS = MILLISECONDS_PER_DAY;

type StoredErasure = Omit<UserErasure, "revision">;
type DeletionHandler = RegisteredHook<Hook.USER_DELETED>;

/** How an account is deleted, but for its row. A stop makes them all run again from their start. */
export interface AccountDeletionSteps {
  /** Takes the platform ownership from the user, or rejects when no one else has it. */
  giveUpPlatformOwnership(user: User): Promise<void>;
  /** Gives the platform ownership back to a user whose account stays. */
  takeBackPlatformOwnership(user: User): Promise<void>;
  /** Leaves every workspace the user is still in, or rejects when one does not let them. */
  leaveWorkspaces(user: User): Promise<void>;
  /** Deletes what the account keeps elsewhere, once nothing can refuse the deletion any more. */
  deleteContent(user: User): Promise<void>;
}

/**
 * Runs `work` as the erased member `userId`, so none of its writes is recorded
 * under the member's name, or with what the member is named by.
 */
export function runAsErasedMember<T>(
  userId: string,
  work: () => Promise<T>,
): Promise<T> {
  const principal: ReturnType<typeof fixedAuditPrincipal> &
    ErasedMemberPrincipal = {
    ...fixedAuditPrincipal(ERASED_MEMBER_SOURCE),
    erasedUserId: userId,
  };
  return runWithRequestPrincipal(principal, work);
}

function holdEnd(): Date {
  return new Date(Date.now() + getUserErasureConfig().holdMs);
}

function retryDate(tries: number): Date {
  const { firstRetryMs, maxRetryMs } = getUserErasureConfig();
  const wait = Math.min(maxRetryMs, firstRetryMs * BACKOFF_FACTOR ** tries);
  return new Date(Date.now() + wait);
}

function pendingOf({ moduleId, handler }: DeletionHandler): PendingErasureHook {
  return { moduleId: moduleId ?? null, handler: handler.name };
}

function moduleName(moduleId: string | null | undefined): string {
  return moduleId ?? "unknown";
}

/**
 * The registered handlers `pending` stands for: those of its name, or every
 * one of its module when an update of the module renamed it.
 */
function handlersOf(
  pending: PendingErasureHook,
  registered: DeletionHandler[],
): DeletionHandler[] {
  const ofModule = registered.filter(
    ({ moduleId }) => (moduleId ?? null) === pending.moduleId,
  );
  const named = ofModule.filter(
    ({ handler }) => handler.name === pending.handler,
  );
  return named.length > 0 ? named : ofModule;
}

/** What `cause` says, without the member's email, which a module's error may quote. */
function describeFailure(cause: unknown, email: string): string {
  const text =
    cause instanceof Error ? (cause.stack ?? cause.message) : String(cause);
  if (!email) return text;
  return text.replace(
    new RegExp(DefaultDataCompareTypes.escapeRegex(email), "gi"),
    "<the member's email>",
  );
}

/**
 * An erasure this instance holds: it keeps `nextTryAt` ahead for as long as
 * the handlers run, so no other instance takes the row up meanwhile.
 */
class HeldErasure {
  private writes: Promise<unknown> = Promise.resolve();
  private released = false;
  private readonly renewal: NodeJS.Timeout;

  constructor(
    private stored: StoredErasure,
    private revision: string | undefined,
  ) {
    this.renewal = setInterval(
      () =>
        this.update({ nextTryAt: holdEnd() }).catch((error: unknown) =>
          this.logUnsaved(error),
        ),
      getUserErasureConfig().holdMs / RENEWALS_PER_HOLD,
    ).unref();
  }

  /** The row as this instance last wrote it. */
  get erasure(): StoredErasure {
    return this.stored;
  }

  /** Whether another instance took the row over, or this one let go of it. */
  get lost(): boolean {
    return this.released || this.revision === undefined;
  }

  /** Writes nothing more. The row is taken up again once the hold runs out. */
  release(): void {
    this.released = true;
    clearInterval(this.renewal);
  }

  /**
   * Writes `patch`, after the writes before it. A write that fails is logged:
   * the row then says more is left to run than there is, never less.
   *
   * @returns Whether the row holds `patch`
   */
  update(patch: Partial<StoredErasure>): Promise<boolean> {
    const write = this.writes.then(async () => {
      if (this.released || this.revision === undefined) return false;
      try {
        this.revision = await GetModel(UserErasureModel).advance(
          this.stored._id,
          this.revision,
          patch,
        );
      } catch (error) {
        this.logUnsaved(error);
        return false;
      }
      if (this.revision === undefined) return false;
      this.stored = { ...this.stored, ...patch };
      return true;
    });
    this.writes = write;
    return write;
  }

  /** Writes `patch`, or throws: what the caller does next is safe only once the row holds it. */
  async store(patch: Partial<StoredErasure>): Promise<void> {
    if (await this.update(patch)) return;
    throw new Error("this instance no longer holds the stored deletion");
  }

  /** Writes `patch` and lets go of the row for the next look to take up. */
  async handOver(patch: Partial<StoredErasure>): Promise<boolean> {
    await this.stopRenewing();
    return this.update({ ...patch, nextTryAt: new Date() });
  }

  /**
   * Writes `patch` and lets go of the row until its next try, further away
   * each time.
   *
   * @returns Whether the next try is stored
   */
  async tryLater(patch: Partial<StoredErasure> = {}): Promise<boolean> {
    await this.stopRenewing();
    const { tries } = this.stored;
    return this.update({
      ...patch,
      tries: tries + 1,
      nextTryAt: retryDate(tries),
    });
  }

  /** Removes the row: nothing is left to run. */
  async forget(): Promise<void> {
    await this.stopRenewing();
    if (this.released || this.revision === undefined) return;
    try {
      await GetModel(UserErasureModel).forget(this.stored._id, this.revision);
    } catch (error) {
      this.logUnsaved(error);
    }
  }

  async stopRenewing(): Promise<void> {
    clearInterval(this.renewal);
    await this.writes;
  }

  private logUnsaved(cause: unknown): void {
    Logging.Error(
      `[DMS] could not record the erasure of deleted user '${this.stored._id}': ${describeFailure(cause, this.stored.email)}`,
    );
  }
}

/** The date no row about the deleted user is newer than: the same on every try. */
function deletionDate({ deletedAt, requestedAt }: StoredErasure): Date {
  return new Date(deletedAt ?? requestedAt);
}

async function succeeds(
  { moduleId, handler }: DeletionHandler,
  erasure: StoredErasure,
): Promise<boolean> {
  const { _id: userId, email, tenantIds, reason } = erasure;
  const payload: UserDeletedHookPayload = {
    userId,
    email,
    tenantIds: [...tenantIds],
    reason,
    deletedAt: deletionDate(erasure),
  };
  try {
    await handler(payload);
    return true;
  } catch (error) {
    Logging.Error(
      `[DMS] the USER_DELETED hook of module '${moduleName(moduleId)}' failed for deleted user '${userId}' and will run again: ${describeFailure(error, email)}`,
    );
    return false;
  }
}

/** Whether the handler of a module that is no longer installed was waited for long enough. */
function isOverdue(erasure: StoredErasure): boolean {
  return (
    Date.now() - deletionDate(erasure).getTime() >=
    getUserErasureConfig().missingModuleMs
  );
}

/**
 * Whether `hook` reads the whole audit trail, which no request waits for: a
 * deletion leaves it to the next look for unfinished erasures.
 */
function runsAfterAnswer({ handler }: DeletionHandler): boolean {
  return handler.name === eraseFromAuditTrails.name;
}

/**
 * Runs the pending handlers in registration order, each whatever the others
 * do, and strikes off each one that succeeds as soon as it does. What is left
 * is stored for the next try, and the row goes when nothing is.
 *
 * @param answering Whether a request waits, which leaves out the handlers
 * {@link runsAfterAnswer} names
 */
async function runPendingHandlers(
  held: HeldErasure,
  answering = false,
): Promise<void> {
  const { erasure } = held;
  const registered = GetRegisteredHooks(Hook.USER_DELETED);
  const missing = erasure.pendingHooks.filter(
    (pending) => handlersOf(pending, registered).length === 0,
  );
  const wanted = new Set(
    erasure.pendingHooks.flatMap((pending) => handlersOf(pending, registered)),
  );
  const unfinished = new Set(registered.filter((hook) => wanted.has(hook)));
  const pendingHooks = () => [...missing, ...[...unfinished].map(pendingOf)];

  let failed = false;
  for (const hook of unfinished) {
    if (held.lost) return;
    if (answering && runsAfterAnswer(hook)) continue;
    if (!(await succeeds(hook, erasure))) {
      failed = true;
      continue;
    }
    unfinished.delete(hook);
    await held.update({ pendingHooks: pendingHooks() });
  }
  if (held.lost) return;

  if (missing.length > 0 && isOverdue(erasure)) {
    for (const { moduleId } of missing) {
      Logging.Error(
        `[DMS] gave up on the USER_DELETED hook of module '${moduleName(moduleId)}', which is no longer installed or registers none: what it keeps about deleted user '${erasure._id}' stays`,
      );
    }
    missing.length = 0;
  }
  if (pendingHooks().length === 0) return held.forget();
  const left = { pendingHooks: pendingHooks() };
  if (answering && !failed && missing.length === 0) {
    await held.handOver(left);
    return;
  }
  await held.tryLater(left);
}

async function workspacesOf(userId: string): Promise<string[]> {
  const memberships = await GetModel(
    TenantMemberModel,
    CROSS_INSTANCE,
  ).listByUserWithTenantIds(userId);
  return memberships.map(({ tenantId }) => tenantId);
}

/**
 * Deletes the account `held` is for, from wherever a stop cut it. The row
 * holds every workspace the user leaves before they leave it, because the
 * memberships no longer tell afterwards, the addresses they had, because the
 * erasure of their invitations takes them out, and the date of the deletion
 * before the account goes, because the email is free from then on.
 */
async function deleteHeldAccount(
  held: HeldErasure,
  user: User,
  steps: AccountDeletionSteps,
): Promise<void> {
  if (user.owner) {
    await held.store({ ownedPlatform: true });
    await steps.giveUpPlatformOwnership(user);
  }
  const known = held.erasure.tenantIds;
  const joined = (await workspacesOf(user._id)).filter(
    (tenantId) => !known.includes(tenantId),
  );
  if (joined.length > 0) await held.store({ tenantIds: [...known, ...joined] });
  await steps.leaveWorkspaces(user);
  await steps.deleteContent(user);
  await held.store({
    email: user.email,
    name: user.name,
    knownAs: { emails: await addressesOf(user._id, user.email), names: [] },
    deletedAt: new Date(),
  });
  await GetModel(UserModel).delete(user._id);
  await held.update({ stage: "modules", tries: 0 });
}

/**
 * Ends the deletion `held` is for, and leaves the account as it was. One this
 * instance lost stays stored, and whoever takes it up decides.
 */
async function keepAccount(
  held: HeldErasure,
  user: User,
  steps: AccountDeletionSteps,
): Promise<void> {
  if (held.lost) return;
  if (held.erasure.ownedPlatform) await steps.takeBackPlatformOwnership(user);
  await held.forget();
}

function logFailedDeletion(
  { _id, email }: StoredErasure,
  outcome: string,
  cause: unknown,
): void {
  Logging.Error(
    `[DMS] the deletion of user '${_id}' ${outcome}: ${describeFailure(cause, email)}`,
  );
}

/** The erasures this instance works on, which a stop releases. */
const running = new Set<HeldErasure>();

async function runHeld(
  held: HeldErasure,
  work: () => Promise<void>,
): Promise<void> {
  running.add(held);
  try {
    await work();
  } finally {
    running.delete(held);
    await held.stopRenewing();
  }
}

/**
 * Deletes an account, then runs every `Hook.USER_DELETED` handler once, but
 * those {@link runsAfterAnswer} names, which the next look runs. A handler that
 * fails never rejects this call: it runs again later, see
 * {@link startUserErasures}.
 *
 * The deletion is stored before anything goes, so another instance, or the
 * next start, finishes one that a stop cut. It rejects while the user is still
 * in a workspace, and nothing is left stored: they can sign in and ask again.
 * Once they are in none, they cannot, so a failure is tried again without them.
 *
 * @param user The account to delete, which the caller checked may be deleted
 */
export async function deleteUserAndErase(
  user: User,
  payload: Omit<UserDeletedHookPayload, "deletedAt">,
  steps: AccountDeletionSteps,
): Promise<void> {
  const erasures = GetModel(UserErasureModel);
  const cut = await erasures.get(payload.userId);
  const erasure: StoredErasure = {
    _id: payload.userId,
    email: payload.email,
    tenantIds: [...new Set([...(cut?.tenantIds ?? []), ...payload.tenantIds])],
    ownedPlatform: cut?.ownedPlatform ?? false,
    reason: payload.reason,
    stage: "account",
    requestedAt: new Date(),
    pendingHooks: GetRegisteredHooks(Hook.USER_DELETED).map(pendingOf),
    tries: 0,
    nextTryAt: holdEnd(),
  };
  const held = new HeldErasure(erasure, await erasures.record(erasure));
  await runHeld(held, async () => {
    try {
      await deleteHeldAccount(held, user, steps);
    } catch (error) {
      if ((await workspacesOf(user._id)).length > 0) {
        await keepAccount(held, user, steps);
        throw error;
      }
      if (!(await held.tryLater())) throw error;
      logFailedDeletion(held.erasure, "failed and will run again", error);
      return;
    }
    await runPendingHandlers(held, true);
  });
}

/** Whether `cause` says no to the deletion, and not only for now, as a paused workspace does. */
function isRefusal(cause: unknown): boolean {
  return (
    IsHTTPResult(cause) &&
    cause.getStatus() < HTTP_SERVER_ERROR_MIN &&
    cause.getBody() !== ADMISSION_PAUSED
  );
}

/**
 * Goes on with a deletion that a stop cut. While the user is still in a
 * workspace, a refusal ends it, and so does the day after the request: the
 * account stays, and they can ask again.
 *
 * @returns Whether the account is gone
 */
async function resumeDeletion(
  held: HeldErasure,
  user: User,
  steps: AccountDeletionSteps,
): Promise<boolean> {
  try {
    await deleteHeldAccount(held, user, steps);
    return true;
  } catch (error) {
    const waitedMs = Date.now() - held.erasure.requestedAt.getTime();
    if (
      (isRefusal(error) || waitedMs >= RESUME_LIMIT_MS) &&
      (await workspacesOf(user._id)).length > 0
    ) {
      logFailedDeletion(held.erasure, "ended, and the account stays", error);
      await keepAccount(held, user, steps);
      return false;
    }
    logFailedDeletion(held.erasure, "failed and will run again", error);
    await held.tryLater();
    return false;
  }
}

/**
 * Takes one erasure up, unless another instance does. Only a row its user's
 * own request stored may delete an account: any other row whose account exists
 * is dropped, and no handler runs. A stop that lands before the work begins
 * leaves the row as claimed, like {@link HeldErasure.release}.
 */
async function takeUp(
  erasure: UserErasure,
  signal: AbortSignal,
  steps: AccountDeletionSteps,
): Promise<void> {
  const revision = await GetModel(UserErasureModel).advance(
    erasure._id,
    erasure.revision,
    { nextTryAt: holdEnd() },
  );
  if (revision === undefined) return;
  const user = await GetModel(UserModel).get(erasure._id);
  if (signal.aborted) return;
  if (user && erasure.stage !== "account") {
    await GetModel(UserErasureModel).forget(erasure._id, revision);
    return;
  }
  const held = new HeldErasure(erasure, revision);
  await runAsErasedMember(erasure._id, () =>
    runHeld(held, async () => {
      if (user && !(await resumeDeletion(held, user, steps))) return;
      await runPendingHandlers(held);
    }),
  );
}

/** Goes on with the deletions and handlers whose next try is due, those a stopped instance left included. */
async function runDueErasures(
  signal: AbortSignal,
  steps: AccountDeletionSteps,
): Promise<void> {
  const due = await GetModel(UserErasureModel).listDue(new Date());
  for (const erasure of due) {
    if (signal.aborted) return;
    try {
      await takeUp(erasure, signal, steps);
    } catch (error) {
      Logging.Error(
        `[DMS] could not take up the erasure of deleted user '${erasure._id}': ${describeFailure(error, erasure.email)}`,
      );
    }
  }
}

/**
 * Looks for due erasures now and every `pollEveryMs`, one look at a time. Call
 * it once every module has started: a handler not registered yet would count
 * as one of a module that is no longer installed.
 *
 * @returns Stops looking. A handler already running is not waited for: its row
 * stays as stored, for the next start or another instance.
 */
export function startUserErasures(steps: AccountDeletionSteps): () => void {
  const stopped = new AbortController();
  let looking: Promise<void> | undefined;
  const look = () => {
    looking ??= runDueErasures(stopped.signal, steps)
      .catch((error: unknown) => {
        Logging.Error("[DMS] could not look for unfinished erasures:", error);
      })
      .finally(() => {
        looking = undefined;
      });
  };
  look();
  const timer = setInterval(look, getUserErasureConfig().pollEveryMs).unref();
  return () => {
    stopped.abort();
    clearInterval(timer);
    for (const held of running) held.release();
  };
}
