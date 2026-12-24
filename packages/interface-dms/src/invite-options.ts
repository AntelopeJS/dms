import type { UserInvite } from "./db";
import type { InviteReplacementReason } from "./hooks";
import type { InviteExtensionPayloads } from "./invite-extensions";

/** Who {@link inviteUserToTenant} brings into a tenant, and how. */
export interface InviteUserToTenantOptions {
  tenantId: string;
  /**
   * Address to look up among the accounts, and to invite when none has it. Its
   * case and surrounding spaces do not matter.
   */
  email: string;
  /** Names the invitee in the email. Unused when an account has the address. */
  firstname?: string | null;
  /** Names the invitee in the email. Unused when an account has the address. */
  lastname?: string | null;
  /**
   * Language of the email, and of the account the invitee creates unless they
   * pick another one. Defaults to `"en"`.
   */
  language?: string;
  /**
   * Roles granted on joining; none when left out. A person who is already a
   * member ends up with exactly these roles.
   */
  roleIds?: string[];
  /**
   * Whether the person becomes an owner of the tenant. Defaults to `false`,
   * which takes the ownership away from a person who is already an owner.
   */
  asTenantOwner?: boolean;
  /** Opt-in: dispatch `sendAdminInviteEmail` after the invite row is created. */
  sendEmail?: boolean;
  /**
   * With `sendEmail`, wait for the email instead of sending it in the
   * background, and report its outcome as the result's `emailDelivery`. The
   * invitation is kept either way, so the caller can tell the inviter to
   * resend it when the email did not leave.
   */
  awaitEmailDelivery?: boolean;
  /** Who sends the invitation, named in its email. */
  inviterName?: string;
  /**
   * Id of the user who sends the invitation, shown next to it in the list. Not
   * recorded when an account has the address.
   */
  invitedBy?: string | null;
  /** Module payloads collected in the invite modal, keyed by extension key. */
  extensions?: InviteExtensionPayloads;
}

/**
 * Whether a tenant invitation's email left. The cause of a `failed` one goes to
 * the server log only.
 */
export type InviteEmailDelivery = "sent" | "failed";

/** The outcome for an address no account has: an invitation waits for it. */
export interface InvitedUserResult {
  kind: "invited";
  /** See {@link CreateUserInviteTokenResult.inviteId}. */
  inviteId: string;
  /**
   * See {@link CreateUserInviteTokenResult.token}. With `sendEmail`, a call
   * that yields to another invitation reissues it, and returns its new token.
   * It has none when that invitation is gone by then, and no email is sent.
   */
  token?: string;
  /**
   * Outcome of the invitation email. Set only when the call passed both
   * `sendEmail` and `awaitEmailDelivery`.
   */
  emailDelivery?: InviteEmailDelivery;
}

/**
 * `added` when an account has the address: it is a member now, and no
 * invitation exists. `invited` otherwise.
 */
export type InviteUserToTenantResult =
  | { kind: "added"; userId: string }
  | InvitedUserResult;

/** The invitation {@link createUserInviteToken} stores. */
export interface CreateUserInviteTokenOptions {
  tenantId: string;
  /** Stored trimmed and lowercased. */
  email: string;
  /** Stored as `null` when left out. */
  firstname?: string | null;
  /** Stored as `null` when left out. */
  lastname?: string | null;
  /**
   * Language of the emails sent for the invitation, and of the account the
   * invitee creates unless they pick another one.
   */
  language: string;
  /** Roles granted on joining. */
  roleIds: string[];
  /** Whether the invitee joins as an owner of the tenant. */
  asTenantOwner: boolean;
  /** Id of the user who sends the invitation; `null` when nobody signed in did. */
  invitedBy?: string | null;
  /**
   * Module payloads, keyed by extension key. They are stored unchecked: the
   * schema of each extension validates its own when the invitee joins.
   */
  extensions?: InviteExtensionPayloads;
  /**
   * How to report the deletion of an invitation this one displaces. Defaults
   * to `replaced`; a resend passes `resent`, which reissues the same
   * invitation and must not have contributors undo what it carries.
   */
  replacementReason?: InviteReplacementReason;
  /** Exact incarnation to replace, including a retained snapshot during a retry. */
  replacesInvite?: UserInvite;
}

/** The invitation the tenant keeps for the address. */
export interface CreateUserInviteTokenResult {
  /** The one a concurrent call created, when this call yielded to it. */
  inviteId: string;
  /**
   * The token the invitation's link carries. Only its digest is stored, so
   * only the call that minted it receives it: a call that yields to an
   * invitation a concurrent call created gets its `inviteId` alone.
   */
  token?: string;
}
