import {
  GetResponsibleModule,
  RunWithResponsibleModule,
} from "@antelopejs/interface-core";
import { Logging } from "@antelopejs/interface-core/logging";
import type {
  TenantDataExportContribution,
  TenantExportArchive,
} from "./tenant-export";
import { OwnedRegistry } from "./utils/internal/owned-registry";
import type {
  TenantProvisioningHookPayload,
  InviteHookPayload,
  InviteCreatedHookPayload,
  InviteDeletedHookPayload,
  MemberChangeHookPayload,
  MemberHookPayload,
  TenantDeletionContext,
  MemberRemovedHookPayload,
  UserDeletedHookPayload,
  UserRegisteredHookPayload,
  HookRegistrationOptions,
} from "./hook-types";

export type * from "./hook-types";

export * from "./tenant-export";

/**
 * A platform event a module reacts to with {@link RegisterHook}. The arguments
 * and the result of each one are in {@link HookSignatures}.
 *
 * Every `INVITE_*` and `MEMBER_*` hook runs inside `changeTenantMembers`. A
 * handler that refuses throws an `HTTPResult` with a 4xx status. Any other
 * error keeps the lifecycle admission of the workspace, which blocks its
 * deletion until the process stops or `releaseTenantLifecycleAttempt` retires
 * the admission.
 */
export enum Hook {
  /**
   * The database schemas are registered and the DMS is about to serve.
   *
   * It behaves like an already-resolved promise: the DMS fires it once per
   * start, and a handler registered after that — by a module loaded or
   * reloaded while the DMS runs — runs at once, in the background. It fires
   * again on every DMS start, and a reloaded module registers again, so a
   * handler may run several times over the life of a process and must be
   * safe to replay against a live database.
   *
   * Handlers registered before the start run during it, in series, and one
   * that throws fails the DMS start. The failure of a handler registered later
   * is logged.
   */
  DATABASE_INITIALIZED = "database:initialized",
  /**
   * A workspace is being provisioned, and nothing of it is final yet.
   *
   * Handlers run in series, each awaited before the next, and one that throws
   * propagates to whoever is provisioning: that emitter must then unwind the
   * workspace it was creating. That direction is the guarantee, and the reason
   * to fire before the commit rather than after it — a workspace never ends up
   * provisioned while the enrichment a consumer needed failed to be written.
   *
   * The other direction is not guaranteed and cannot be: there is no shared
   * transaction to enlist in. A handler that already returned has committed
   * its own rows, and neither a later handler throwing nor the emitter failing
   * afterwards takes them back. Key that write on `tenantId` so it can be
   * cleaned up along with the workspace, and make it idempotent so a retried
   * signup does not double it.
   *
   * It fires when a tenant is created, through `ProvisionTenant`
   * (`@antelopejs/interface-dms/tenant-provisioning`): by the DMS for the
   * `default` tenant, once every module has started, on the replica holding its
   * provisioning lease; by the signup flow of a SaaS module for each workspace
   * it creates. It is where a module writes the default data a tenant starts
   * with: once it succeeded, that data belongs to the tenant and nothing writes
   * it again on a later start. The `default` tenant's handlers run again after
   * an attempt that failed or whose process died, so a handler skips what it
   * already wrote. Two runs can overlap: a replica that stops renewing its
   * lease is taken over even while its handlers still run.
   */
  TENANT_BEING_PROVISIONED = "tenant:being-provisioned",
  /**
   * A workspace is being deleted. The module that deletes it fires the hook:
   * the DMS deletes no workspace by itself. The DMS handles the hook by
   * deleting the members, invitations, roles, exports and events of the
   * workspace, its fields hidden from AI and the actions agents proposed in it,
   * so another handler may find them gone. `MEMBER_REMOVED` and
   * `INVITE_DELETED` do not fire for them.
   *
   * A handler that throws rejects the dispatch, and the handlers after it do
   * not run. The hook can fire several times for one deletion: delete what is
   * still there, and deduplicate any other effect by `context.operationId`.
   */
  TENANT_DELETED = "tenant:deleted",
  /**
   * The data of a workspace is being exported. Each handler adds the part of
   * its module: entries it writes to the archive, a
   * {@link TenantDataExportContribution} it returns, or both. It is the only
   * hook whose handlers return a result. Register one with
   * {@link RegisterTenantDataExportContributor}.
   *
   * It fires once per export, and the handlers run one after another in
   * registration order. One that throws does not stop the others: the manifest
   * records its failure and the export is partial. An export whose `signal`
   * aborts fails as a whole.
   */
  TENANT_DATA_EXPORT = "tenant:data-export",
  /**
   * An invitation is about to be stored, either a new one or one that replaces
   * another (a resend, or a second invitation of the same address). A handler
   * that throws refuses it.
   *
   * Without a `deliveryId` the invitation is new. When another call invites the
   * same address at the same time, the hook can fire twice for one call, or
   * fire for an invitation that is never stored.
   *
   * With a `deliveryId` it replaces another one, for which `INVITE_DELETED` has
   * already fired. The DMS retries a replacement that failed, at its next start
   * and every night, and fires the hook again with the same `deliveryId`.
   */
  INVITE_BEING_CREATED = "invite:being-created",
  /**
   * An invitation was stored. Its email has not been sent yet. A handler that
   * throws fails the call that created it: the invitation stays, but the caller
   * gets no token and no email is sent.
   *
   * It fires once for a new invitation. For one that replaces another
   * (`deliveryId` set), it fires again when the replacement failed or was cut
   * before it was complete.
   */
  INVITE_CREATED = "invite:created",
  /**
   * An invitation ended, for the reason the payload gives. Fired just before
   * its row is deleted: after an invitee who accepted became a member, and
   * before the invitation that replaces it is created.
   *
   * The outcome is already stored, so a handler cannot refuse it. One that
   * throws holds back the steps after it. The DMS then runs every handler
   * again, at its next start and every night, with the same `deliveryId`. Two
   * instances may do so at the same time.
   */
  INVITE_DELETED = "invite:deleted",
  /**
   * A user is about to join a workspace: added directly, made its first owner
   * at onboarding, or let in by an invitation they accepted (`deliveryId` set).
   * Fired after `MEMBER_BEING_CHANGED` and before the row is written. A change
   * to an existing member does not fire it.
   *
   * A handler that throws refuses the membership. An acceptance stays stored:
   * the DMS retries it at its next start and every night, and fires the hook
   * again with the same `deliveryId`.
   */
  MEMBER_BEING_ADDED = "member:being-added",
  /**
   * Policy veto, fired by `changeTenantMembers` under lifecycle admission
   * before every membership write — one call per {@link MemberChange}, roles
   * and removals included. Throwing refuses the write.
   *
   * An accepted invitation is an `added` change with a `deliveryId`, which does
   * not exempt it from policy. The hook fires after the acceptance is stored,
   * and again on each retry until the membership is written.
   */
  MEMBER_BEING_CHANGED = "member:being-changed",
  /**
   * A user joined a workspace, and the row is written. A handler that throws
   * fails the call, but the user stays a member.
   *
   * It fires once for a user added directly, even when that call is retried.
   * After an accepted invitation (`deliveryId` set), it fires again each time a
   * later step of the acceptance failed and is retried.
   */
  MEMBER_ADDED = "member:added",
  /**
   * Members are leaving a workspace. Fired just before their rows are deleted,
   * and again when a server stop cut the deletion of an account there.
   *
   * A handler that throws stops the removal, and the members stay. The hook
   * fires again when the removal is retried.
   */
  MEMBER_REMOVED = "member:removed",
  /**
   * A new account joined a workspace: an invitee signed up, with a password or
   * through a sign-in provider, or a module called `announceRegistration`. The
   * account created at onboarding does not fire it.
   *
   * A handler that throws does not fail the registration. The DMS logs the
   * error, does not run the handlers after it, and does not fire the hook
   * again.
   */
  USER_REGISTERED = "user:registered",
  /**
   * A user was deleted, by any path — today, deleting one's own account
   * (`reason: "self"`). Fired once the DMS has removed what it keeps about
   * them (memberships, sessions, notifications, sign-in links and the user
   * row); a module keeping per-user or per-tenant rows of its own deletes
   * them here, `tenantIds` naming the workspaces the user belonged to.
   *
   * A handler that throws does not bring the account back, nor stop the
   * handlers after it. The DMS runs it again, after a restart too, until it
   * succeeds. A module that is no longer installed has 30 days to come back.
   *
   * A handler must therefore accept to run twice, to run after a try that
   * stopped halfway, and to run long after the deletion. By then a new account
   * may use the same email: match on `userId`, and leave alone what carries
   * only the email and is newer than `deletedAt`.
   *
   * The first retry comes a minute after the failure, the later ones further
   * apart, up to an hour, on any instance of the DMS. The DMS finds the handler
   * again by its module and its function name, so register a named function
   * from `construct()` or `start()`. Handlers of a module that share a name run
   * again together, and all of them do when none has the name. After the 30
   * days of a missing module, the DMS logs an error and gives up.
   */
  USER_DELETED = "user:deleted",
}

/**
 * The arguments each hook passes to its handlers, and the result it expects
 * from them. A `result` of `undefined` marks an event, whose dispatchers
 * discard what the handlers return.
 */
export interface HookSignatures {
  [Hook.DATABASE_INITIALIZED]: {
    args: [];
    result: undefined;
  };
  [Hook.TENANT_BEING_PROVISIONED]: {
    args: [payload: TenantProvisioningHookPayload];
    result: undefined;
  };
  [Hook.TENANT_DELETED]: {
    args: [tenantId: string, context?: TenantDeletionContext];
    result: undefined;
  };
  [Hook.TENANT_DATA_EXPORT]: {
    args: [tenantId: string, archive: TenantExportArchive, signal: AbortSignal];
    result: TenantDataExportContribution | void;
  };
  [Hook.INVITE_BEING_CREATED]: {
    args: [payload: InviteHookPayload];
    result: undefined;
  };
  [Hook.INVITE_CREATED]: {
    args: [payload: InviteCreatedHookPayload];
    result: undefined;
  };
  [Hook.INVITE_DELETED]: {
    args: [payload: InviteDeletedHookPayload];
    result: undefined;
  };
  [Hook.MEMBER_BEING_ADDED]: {
    args: [payload: MemberHookPayload];
    result: undefined;
  };
  [Hook.MEMBER_BEING_CHANGED]: {
    args: [payload: MemberChangeHookPayload];
    result: undefined;
  };
  [Hook.MEMBER_ADDED]: {
    args: [payload: MemberHookPayload];
    result: undefined;
  };
  [Hook.MEMBER_REMOVED]: {
    args: [payload: MemberRemovedHookPayload];
    result: undefined;
  };
  [Hook.USER_DELETED]: {
    args: [payload: UserDeletedHookPayload];
    result: undefined;
  };
  [Hook.USER_REGISTERED]: {
    args: [payload: UserRegisteredHookPayload];
    result: undefined;
  };
}

/**
 * What a handler of `H` may return. A hook whose result is `undefined` is an
 * event: its dispatchers discard what handlers return, so any value or promise
 * is accepted, an `async` handler and one returning a write's result included.
 * A hook with a result expects that result, or a promise of it.
 */
export type HookHandlerResult<H extends Hook> = [
  HookSignatures[H]["result"],
] extends [undefined]
  ? unknown
  : Promise<HookSignatures[H]["result"]> | HookSignatures[H]["result"];

/** A function {@link RegisterHook} accepts for the hook `H`. */
export type HookHandler<H extends Hook> = (
  ...args: HookSignatures[H]["args"]
) => HookHandlerResult<H>;

/** One registered handler, as {@link GetRegisteredHooks} returns it. */
export interface RegisteredHook<H extends Hook> {
  /** Owning module, undefined when it could not be resolved. */
  moduleId?: string;
  /** Called directly: the caller handles what it throws. */
  handler: HookHandler<H>;
}

/**
 * Hooks whose firing is a state rather than an event: once settled with
 * {@link SettleHook}, a handler registered afterwards runs at once.
 */
export type StickyHook = Hook.DATABASE_INITIALIZED;

interface HookEntry<H extends Hook> {
  callback: HookHandler<H>;
  moduleId?: string;
}

interface SettledHook<H extends Hook> {
  args: HookSignatures[H]["args"];
}

class HookState<H extends Hook> {
  readonly handlers = new OwnedRegistry<HookEntry<H>>();
  readonly settled = new OwnedRegistry<SettledHook<H>>();
}

type HookStates = { [H in Hook]: HookState<H> };

const hookStates: HookStates = {
  [Hook.DATABASE_INITIALIZED]: new HookState(),
  [Hook.TENANT_BEING_PROVISIONED]: new HookState(),
  [Hook.TENANT_DELETED]: new HookState(),
  [Hook.TENANT_DATA_EXPORT]: new HookState(),
  [Hook.INVITE_BEING_CREATED]: new HookState(),
  [Hook.INVITE_CREATED]: new HookState(),
  [Hook.INVITE_DELETED]: new HookState(),
  [Hook.MEMBER_BEING_ADDED]: new HookState(),
  [Hook.MEMBER_BEING_CHANGED]: new HookState(),
  [Hook.MEMBER_ADDED]: new HookState(),
  [Hook.MEMBER_REMOVED]: new HookState(),
  [Hook.USER_DELETED]: new HookState(),
  [Hook.USER_REGISTERED]: new HookState(),
};

function getHooks<H extends Hook>(name: H): OwnedRegistry<HookEntry<H>> {
  return hookStates[name].handlers;
}

/**
 * Runs a handler registered after its hook settled, without blocking the
 * registration: the registering module's `construct()` or `start()` neither
 * waits for it nor sees its failure.
 */
function runLateHandler<H extends Hook>(
  name: H,
  settled: SettledHook<H>,
  callback: HookHandler<H>,
  owner: string | undefined,
): void {
  const run = async () => callback(...settled.args);
  const runAsOwner = async () =>
    owner ? RunWithResponsibleModule(owner, run) : run();
  void Promise.resolve()
    .then(runAsOwner)
    .catch((error: unknown) => {
      Logging.Error(
        `Hook '${name}' handler of module '${owner ?? "unknown"}' failed:`,
        error,
      );
    });
}

/**
 * Run `callback` whenever `name` fires, after the handlers registered before
 * it.
 *
 * The handler belongs to the module generation that registers it and is
 * released when that generation is destroyed: a module reloaded in development
 * registers again from its next generation, and its previous handler is gone
 * rather than running beside the new one. Nothing has to be unregistered on
 * the way out.
 *
 * A handler for a {@link StickyHook} that has already settled also runs at
 * once, in the background; a failure is logged, never thrown here.
 */
export function RegisterHook<H extends Hook>(
  name: H,
  callback: HookHandler<H>,
  options?: HookRegistrationOptions,
): void {
  const owner = GetResponsibleModule();
  getHooks(name).add({
    callback,
    moduleId: options?.moduleId ?? owner,
  });
  const [settled] = hookStates[name].settled.values();
  if (settled) runLateHandler(name, settled, callback, owner);
}

/**
 * Drop a handler registered with {@link RegisterHook}, for a module that stops
 * listening while it stays loaded. Pass the same function. When it was
 * registered several times, the oldest registration goes.
 */
export function UnregisterHook<H extends Hook>(
  name: H,
  callback: HookHandler<H>,
): void {
  getHooks(name).remove((entry) => entry.callback === callback);
}

/**
 * Exposes the registered handlers along with their owning module, for callers
 * that must invoke each handler with its own arguments — the tenant export
 * archive hands every contributor a differently namespaced archive.
 */
export function GetRegisteredHooks<H extends Hook>(
  name: H,
): RegisteredHook<H>[] {
  return getHooks(name)
    .values()
    .map((entry) => ({
      moduleId: entry.moduleId,
      handler: entry.callback,
    }));
}

/**
 * Registers a tenant data export contributor with an explicit module id, used
 * to namespace its archive entries. Prefer it over a bare `RegisterHook` when
 * the contributor writes to the archive: the id then no longer depends on the
 * call site the runtime attributes the registration to.
 */
export function RegisterTenantDataExportContributor(
  moduleId: string,
  handler: HookHandler<Hook.TENANT_DATA_EXPORT>,
): void {
  RegisterHook(Hook.TENANT_DATA_EXPORT, handler, { moduleId });
}

/**
 * Run every handler of `name` in registration order, each awaited before the
 * next, and discard what they return. A handler that throws rejects the call,
 * and the handlers after it do not run. {@link CollectHooks} runs them all.
 */
export async function ExecuteHooks<H extends Hook>(
  name: H,
  ...args: HookSignatures[H]["args"]
): Promise<void> {
  for (const hook of getHooks(name).values()) {
    await Promise.resolve(hook.callback(...args));
  }
}

/**
 * Fire a {@link StickyHook} and keep it settled: the handlers registered by
 * then run in series, as {@link ExecuteHooks} runs them, along with any
 * registered while they run, and every handler registered afterwards runs at
 * once until {@link UnsettleHook}. A failure propagates and leaves the hook
 * unsettled. Only the DMS calls it, when it starts.
 *
 * The settled state belongs to the calling module generation and goes with it.
 */
export async function SettleHook<H extends StickyHook>(
  name: H,
  ...args: HookSignatures[H]["args"]
): Promise<void> {
  const ran = new Set<HookEntry<H>>();
  let pending = getHooks(name).values();
  while (pending.length > 0) {
    for (const hook of pending) {
      ran.add(hook);
      await Promise.resolve(hook.callback(...args));
    }
    pending = getHooks(name)
      .values()
      .filter((hook) => !ran.has(hook));
  }
  hookStates[name].settled.add({ args });
}

/**
 * End what {@link SettleHook} started: later registrations wait for the hook
 * to be settled again. Only the DMS calls it, when it stops.
 */
export function UnsettleHook(name: StickyHook): void {
  const { settled } = hookStates[name];
  const always = () => true;
  while (settled.has(always)) settled.remove(always);
}

/**
 * Run every handler of `name` in registration order, each awaited before the
 * next, and return what they returned. A handler that throws is logged and adds
 * no entry, and the others still run.
 */
export async function CollectHooks<H extends Hook>(
  name: H,
  ...args: HookSignatures[H]["args"]
): Promise<Awaited<HookHandlerResult<H>>[]> {
  const results: Awaited<HookHandlerResult<H>>[] = [];
  for (const hook of getHooks(name).values()) {
    try {
      const value = await Promise.resolve(hook.callback(...args));
      results.push(value);
    } catch (error) {
      Logging.Error(`Hook '${name}' execution failed:`, error);
    }
  }
  return results;
}
