import {
  GetResponsibleModule,
  RunWithResponsibleModule,
} from "@antelopejs/interface-core";
import { Logging } from "@antelopejs/interface-core/logging";
import type { InviteExtensionPayloads } from "./invite-extension-payloads";
import type {
  TenantDataExportContribution,
  TenantExportArchive,
} from "./tenant-export";
import { OwnedRegistry } from "./utils/internal/owned-registry";

export * from "./tenant-export";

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
   * already wrote.
   */
  TENANT_BEING_PROVISIONED = "tenant:being-provisioned",
  TENANT_DELETED = "tenant:deleted",
  TENANT_DATA_EXPORT = "tenant:data-export",
  INVITE_BEING_CREATED = "invite:being-created",
  INVITE_CREATED = "invite:created",
  INVITE_DELETED = "invite:deleted",
  MEMBER_BEING_ADDED = "member:being-added",
  /**
   * Policy veto, fired by `changeTenantMembers` under lifecycle admission
   * before every membership write — one call per {@link MemberChange}, roles
   * and removals included. Throwing refuses the write.
   */
  MEMBER_BEING_CHANGED = "member:being-changed",
  MEMBER_ADDED = "member:added",
  /**
   * Members are leaving a workspace. Fired just before their rows are deleted,
   * and again when a server stop cut the deletion of an account there.
   */
  MEMBER_REMOVED = "member:removed",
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
   */
  USER_DELETED = "user:deleted",
}

/**
 * The workspace being provisioned, and whatever the caller of the provisioning
 * flow asked to carry along with it.
 */
export interface TenantProvisioningHookPayload {
  tenantId: string;
  /**
   * Account the workspace is being provisioned for. Absent for the `default`
   * tenant, which the DMS provisions on its first start, before any account
   * exists: its owner arrives later, at onboarding.
   */
  userId?: string;
  /**
   * Data the caller of the provisioning flow attached to the request — an
   * acquisition source, a team size, a referral code, whatever that product
   * collects at signup.
   *
   * It is opaque on purpose. The DMS never reads a key of it, never validates
   * it and never stores it: it carries the object to the handlers, and a
   * handler writes what it recognises into its own tables. The shape is a
   * contract between the caller and the handler, one the DMS is deliberately
   * not a party to — which is what lets a consumer collect new fields without
   * a DMS release.
   */
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Provisioning extras are opaque consumer data in the published hook payload; the interface does not own their schema.
  extras: Record<string, unknown>;
}

export interface InviteHookPayload {
  tenantId: string;
  email: string;
  asTenantOwner: boolean;
  roleIds: string[];
  /** Stable replacement decision identity; creation hooks may replay. */
  deliveryId?: string;
}

/**
 * Carries no token: an invitation stores only the digest of its token, and a
 * replayed creation has nothing else to hand out.
 */
export interface InviteCreatedHookPayload extends InviteHookPayload {
  inviteId: string;
}

/**
 * Why an invitation row went away. Two of them delete a row without the
 * invitation ending: `accepted` means the invitee joined and it was consumed,
 * `resent` that the same invitation was reissued under a fresh token. Only
 * `cancelled` and `replaced` retire what the invitation stood for.
 */
export type InviteDeletedReason =
  | "accepted"
  | "cancelled"
  | "replaced"
  | "expired"
  | "resent";

/** Reasons under which creating an invitation displaces an existing one. */
export type InviteReplacementReason = Extract<
  InviteDeletedReason,
  "replaced" | "resent"
>;

export interface InviteDeletedHookPayload {
  tenantId: string;
  inviteId: string;
  email: string;
  reason: InviteDeletedReason;
  /** Stable terminal decision identity. Handlers must tolerate concurrent replay. */
  deliveryId?: string;
  /** Payloads the invitation carried, for handlers that must undo their work. */
  extensions?: InviteExtensionPayloads | null;
  /** The user who sent the invitation, or last resent it, if any. */
  invitedBy?: string | null;
}

/** A user joins the tenant. */
export interface MemberAddedChange {
  kind: "added";
  userId: string;
  isTenantOwner: boolean;
  roleIds: string[];
  /** Stable invite delivery identity; it does not exempt the change from policy. */
  deliveryId?: string;
}

/** A member leaves the tenant: removed by an admin, or deleting their account. */
export interface MemberRemovedChange {
  kind: "removed";
  userId: string;
  isTenantOwner: boolean;
}

/** A member's roles change, ownership untouched. */
export interface MemberRolesChange {
  kind: "roles";
  userId: string;
  roleIds: string[];
  previousRoleIds: string[];
}

/** A member is given or loses the owner role. */
export interface MemberOwnershipChange {
  kind: "ownership";
  userId: string;
  isTenantOwner: boolean;
  previousIsTenantOwner: boolean;
}

/** One membership change `changeTenantMembers` announces before writing it. */
export type MemberChange =
  | MemberAddedChange
  | MemberRemovedChange
  | MemberRolesChange
  | MemberOwnershipChange;

/** The tenant a {@link MemberChange} happens in. */
export interface MemberChangeScope {
  tenantId: string;
}

/** Seat classification belongs to the consumer, including support exemptions. */
export type MemberChangeHookPayload = MemberChange & MemberChangeScope;

export interface MemberHookPayload {
  tenantId: string;
  userId: string;
  isTenantOwner: boolean;
  /** Stable invite delivery identity when membership originates from a durable acceptance. */
  deliveryId?: string;
}

/** Tenant deletion hooks can repeat; deduplicate non-idempotent effects by operationId. */
export interface TenantDeletionContext {
  operationId: string;
}

export interface MemberRemovedHookPayload {
  tenantId: string;
  userIds: string[];
}

/** Why a user was deleted: `self`, the user deleted their own account. */
export type UserDeletionReason = "self";

/** What `Hook.USER_DELETED` hands its handlers. */
export interface UserDeletedHookPayload {
  userId: string;
  email: string;
  /** The workspaces the user was a member of, left before the deletion. */
  tenantIds: string[];
  reason: UserDeletionReason;
  /**
   * When the account was deleted, the same on every run of a handler. What
   * carries `email` and is newer may belong to a new account. Absent when the
   * installed DMS is older than this field.
   */
  deletedAt?: Date;
}

export interface UserRegisteredHookPayload {
  tenantId: string;
  userId: string;
  email: string;
  name: string;
}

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

export type HookHandler<H extends Hook> = (
  ...args: HookSignatures[H]["args"]
) => HookHandlerResult<H>;

export interface HookRegistrationOptions {
  /**
   * Overrides the module id auto-detected from the registering call site. It
   * only names the handler: the registration is released with the module
   * generation that made it either way.
   */
  moduleId?: string;
}

export interface RegisteredHook<H extends Hook> {
  /** Owning module, undefined when it could not be resolved. */
  moduleId?: string;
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
 * Run `callback` whenever `name` fires.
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
 * listening while it stays loaded.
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
 * unsettled.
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
 * to be settled again.
 */
export function UnsettleHook(name: StickyHook): void {
  const { settled } = hookStates[name];
  const always = () => true;
  while (settled.has(always)) settled.remove(always);
}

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
