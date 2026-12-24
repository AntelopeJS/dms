import type { UserInvite } from "./db";
import type { InviteReplacementReason } from "./hooks";
import type { InviteExtensionPayloads } from "./invite-extensions";

export interface InviteUserToTenantOptions {
  tenantId: string;
  email: string;
  firstname?: string | null;
  lastname?: string | null;
  language?: string;
  roleIds?: string[];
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
  /** Id of the user who sends the invitation, shown next to it in the list. */
  invitedBy?: string | null;
  /** Module payloads collected in the invite modal, keyed by extension key. */
  extensions?: InviteExtensionPayloads;
}

/** Whether a tenant invitation's email left. */
export type InviteEmailDelivery = "sent" | "failed";

export interface InvitedUserResult {
  kind: "invited";
  inviteId: string;
  /** See {@link CreateUserInviteTokenResult.token}. */
  token?: string;
  /**
   * Outcome of the invitation email. Set only when the call passed both
   * `sendEmail` and `awaitEmailDelivery`.
   */
  emailDelivery?: InviteEmailDelivery;
}

export type InviteUserToTenantResult =
  | { kind: "added"; userId: string }
  | InvitedUserResult;

export interface CreateUserInviteTokenOptions {
  tenantId: string;
  email: string;
  firstname?: string | null;
  lastname?: string | null;
  language: string;
  roleIds: string[];
  asTenantOwner: boolean;
  /** Id of the user who sends the invitation; `null` when nobody signed in did. */
  invitedBy?: string | null;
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

export interface CreateUserInviteTokenResult {
  inviteId: string;
  /**
   * The token the invitation's link carries. Only its digest is stored, so
   * only the call that minted it receives it: a call that yields to an
   * invitation a concurrent call created gets its `inviteId` alone.
   */
  token?: string;
}
