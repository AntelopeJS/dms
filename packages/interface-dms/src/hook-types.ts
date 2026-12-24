import type { InviteExtensionPayloads } from "./invite-extension-payloads";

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

export interface HookRegistrationOptions {
  /**
   * Overrides the module id auto-detected from the registering call site. It
   * only names the handler: the registration is released with the module
   * generation that made it either way.
   */
  moduleId?: string;
}
