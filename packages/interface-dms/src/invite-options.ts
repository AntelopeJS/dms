import type { UserInvite } from "./db";
import type { InviteReplacementReason } from "./hooks";
import type { InviteExtensionPayloads } from "./invite-extensions";

/** Who {@link inviteUserToTenant} brings into a tenant, and how. */
export interface InviteUserToTenantOptions {
  tenantId: string;
  /**
   * Address to look up among the accounts, and to invite unless one has
   * validated it, see {@link InviteUserToTenantOptions.requireAcceptance}. Its
   * case and surrounding spaces do not matter.
   */
  email: string;
  /** Names the invitee in the email. Unused when the call adds a member. */
  firstname?: string | null;
  /** Names the invitee in the email. Unused when the call adds a member. */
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
  /**
   * Invite the address of an account too, instead of adding the account at
   * once: it joins by signing in from the link, and the result is the same for
   * an address with an account and one without. A member keeps being updated in
   * place.
   */
  requireAcceptance?: boolean;
  /**
   * Opt-in: dispatch `sendAdminInviteEmail` after the invite row is created.
   * The result then holds no token: only the email carries the link, so
   * opening it proves the address.
   */
  sendEmail?: boolean;
  /** Without `sendEmail`, see {@link CreateUserInviteTokenOptions.callerEmailsLink}. */
  callerEmailsLink?: boolean;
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
   * recorded when the call adds a member.
   */
  invitedBy?: string | null;
  /** See {@link CreateUserInviteTokenOptions.senderPermission}. */
  senderPermission?: string;
  /** Module payloads collected in the invite modal, keyed by extension key. */
  extensions?: InviteExtensionPayloads;
}

/**
 * Whether a tenant invitation's email left. The cause of a `failed` one goes to
 * the server log only.
 */
export type InviteEmailDelivery = "sent" | "failed";

/** The outcome for an address no account has validated: an invitation waits for it. */
export interface InvitedUserResult {
  kind: "invited";
  /** See {@link CreateUserInviteTokenResult.inviteId}. */
  inviteId: string;
  /**
   * See {@link CreateUserInviteTokenResult.token}. Absent with `sendEmail`:
   * for a link to hand over, call `reissueUserInvite`.
   */
  token?: string;
  /**
   * Outcome of the invitation email. Set only when the call passed both
   * `sendEmail` and `awaitEmailDelivery`.
   */
  emailDelivery?: InviteEmailDelivery;
}

/**
 * `added` when an account has validated the address, unless the call passed
 * `requireAcceptance`, or is a member already: it is a member now, and no
 * invitation exists. `invited` otherwise, also for
 * an account that has not validated the address: the invitation waits for its
 * owner, and grants nothing until then.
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
   * Id of the permission that let `invitedBy` send the invitation. It is then
   * accepted only while they hold that permission in the tenant. Without it,
   * the sender's permissions are not looked at.
   */
  senderPermission?: string;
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
  /**
   * States that the caller emails the link to the invited address itself, and
   * shows it to nobody else: opening the link then proves the address. Without
   * it, a sign-up through the link leaves the address to validate, and cannot
   * take over an account that has a workspace.
   */
  callerEmailsLink?: boolean;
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
