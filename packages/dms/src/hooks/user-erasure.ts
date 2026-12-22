import { runWithRequestPrincipal } from "@antelopejs/interface-api";
import { Logging } from "@antelopejs/interface-core/logging";
import { GetModel } from "@antelopejs/interface-database-decorators";
import type { AuditSource } from "@antelopejs/interface-dms/audit-trail";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import {
  GetRegisteredHooks,
  Hook,
  type RegisteredHook,
  type UserDeletedHookPayload,
} from "@antelopejs/interface-dms/hooks";
import { fixedAuditPrincipal } from "@antelopejs/interface-dms/internal/audit-principal";
import { getUserErasureConfig } from "../config";
import {
  ERASED_AUDIT_ACTOR_ID,
  escapeRegex,
  type PendingErasureHook,
  type UserErasure,
  UserErasureModel,
} from "../db";

/** The member as `AuditEventModel.eraseActor` leaves an event of theirs. */
const ERASED_MEMBER_SOURCE: AuditSource = {
  tenantId: DEFAULT_TENANT_ID,
  actor: { kind: "user", id: ERASED_AUDIT_ACTOR_ID, name: "" },
  origin: { surface: "dashboard" },
};

/** How many times a holder renews its hold before the hold would run out. */
const RENEWALS_PER_HOLD = 4;
const BACKOFF_FACTOR = 2;

type StoredErasure = Omit<UserErasure, "revision">;
type DeletionHandler = RegisteredHook<Hook.USER_DELETED>;

/** Runs `work` as the erased member, so none of its writes is recorded under the member's name. */
export function runAsErasedMember<T>(work: () => Promise<T>): Promise<T> {
  return runWithRequestPrincipal(
    fixedAuditPrincipal(ERASED_MEMBER_SOURCE),
    work,
  );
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
    new RegExp(escapeRegex(email), "gi"),
    "<the member's email>",
  );
}

/**
 * An erasure this instance holds: it keeps `nextTryAt` ahead for as long as
 * the handlers run, so no other instance takes the row up meanwhile.
 */
class HeldErasure {
  private writes: Promise<void> = Promise.resolve();
  private released = false;
  private readonly renewal: NodeJS.Timeout;

  constructor(
    readonly erasure: StoredErasure,
    private revision: string | undefined,
  ) {
    this.renewal = setInterval(
      () => void this.update({ nextTryAt: holdEnd() }),
      getUserErasureConfig().holdMs / RENEWALS_PER_HOLD,
    ).unref();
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
   */
  update(patch: Partial<UserErasure>): Promise<void> {
    this.writes = this.writes.then(async () => {
      if (this.released || this.revision === undefined) return;
      try {
        this.revision = await GetModel(UserErasureModel).advance(
          this.erasure._id,
          this.revision,
          patch,
        );
      } catch (error) {
        this.logUnsaved(error);
      }
    });
    return this.writes;
  }

  /** Removes the row: nothing is left to run. */
  async forget(): Promise<void> {
    await this.stopRenewing();
    if (this.released || this.revision === undefined) return;
    try {
      await GetModel(UserErasureModel).forget(this.erasure._id, this.revision);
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
      `[DMS] could not record the erasure of deleted user '${this.erasure._id}': ${describeFailure(cause, this.erasure.email)}`,
    );
  }
}

async function succeeds(
  { moduleId, handler }: DeletionHandler,
  { _id: userId, email, tenantIds, reason, deletedAt }: StoredErasure,
): Promise<boolean> {
  const payload: UserDeletedHookPayload = {
    userId,
    email,
    tenantIds: [...tenantIds],
    reason,
    deletedAt: new Date(deletedAt),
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
function isOverdue({ deletedAt }: StoredErasure): boolean {
  return (
    Date.now() - deletedAt.getTime() >= getUserErasureConfig().missingModuleMs
  );
}

/**
 * Runs the pending handlers in registration order, each whatever the others
 * do, and strikes off each one that succeeds as soon as it does. What is left
 * is stored for the next try, and the row goes when nothing is.
 */
async function runPendingHandlers(held: HeldErasure): Promise<void> {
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

  for (const hook of unfinished) {
    if (held.lost) return;
    if (!(await succeeds(hook, erasure))) continue;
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
  await held.stopRenewing();
  await held.update({
    pendingHooks: pendingHooks(),
    tries: erasure.tries + 1,
    nextTryAt: retryDate(erasure.tries),
  });
}

/**
 * Deletes an account with `deleteUser`, then runs every `Hook.USER_DELETED`
 * handler once. A handler that fails never rejects this call: it runs again
 * later, see {@link runDueErasures}.
 *
 * The erasure is stored before the account goes, so a stop at any point leaves
 * a row to finish from. It is stored again once the account is gone, because
 * an instance that met the first row while the account still existed dropped it.
 */
export async function deleteUserAndErase(
  payload: Omit<UserDeletedHookPayload, "deletedAt">,
  deleteUser: () => Promise<void>,
): Promise<void> {
  const erasure: StoredErasure = {
    _id: payload.userId,
    email: payload.email,
    tenantIds: payload.tenantIds,
    reason: payload.reason,
    deletedAt: new Date(),
    pendingHooks: GetRegisteredHooks(Hook.USER_DELETED).map(pendingOf),
    tries: 0,
    nextTryAt: holdEnd(),
  };
  const erasures = GetModel(UserErasureModel);
  await erasures.record(erasure);
  await deleteUser();
  try {
    const revision = await erasures.record({
      ...erasure,
      nextTryAt: holdEnd(),
    });
    await runHeld(new HeldErasure(erasure, revision));
  } catch (error) {
    Logging.Error(
      `[DMS] the erasure of deleted user '${payload.userId}' was interrupted and will be taken up again: ${describeFailure(error, payload.email)}`,
    );
  }
}

/** The erasures whose handlers run in this instance, which a stop releases. */
const running = new Set<HeldErasure>();

async function runHeld(held: HeldErasure): Promise<void> {
  running.add(held);
  try {
    await runPendingHandlers(held);
  } finally {
    running.delete(held);
    await held.stopRenewing();
  }
}

/**
 * Takes one erasure up, unless another instance does. An account that still
 * exists was never deleted: its row is dropped and no handler runs.
 */
async function takeUp(erasure: UserErasure): Promise<void> {
  const revision = await GetModel(UserErasureModel).advance(
    erasure._id,
    erasure.revision,
    { nextTryAt: holdEnd() },
  );
  if (revision === undefined) return;
  if (await GetModel(UserModel).get(erasure._id)) {
    await GetModel(UserErasureModel).forget(erasure._id, revision);
    return;
  }
  await runAsErasedMember(() => runHeld(new HeldErasure(erasure, revision)));
}

/** Runs again the handlers whose next try is due, those a stopped instance left included. */
async function runDueErasures(signal: AbortSignal): Promise<void> {
  const due = await GetModel(UserErasureModel).listDue(new Date());
  for (const erasure of due) {
    if (signal.aborted) return;
    try {
      await takeUp(erasure);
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
export function startUserErasures(): () => void {
  const stopped = new AbortController();
  let looking: Promise<void> | undefined;
  const look = () => {
    looking ??= runDueErasures(stopped.signal)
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
