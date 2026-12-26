import type { UserInvite } from "../tables/user_invites.table";
import type { InviteResolutionReason } from "../tables/inviteResolutions.table";

/**
 * The one outcome an invitation gets, before it is stored as an
 * `InviteResolution`.
 */
export interface InviteDecision {
  tenantId: string;
  /** The invitation that ends. The decision keeps a copy of it. */
  invite: UserInvite;
  reason: InviteResolutionReason;
  /** The user who joins. An `accepted` decision cannot complete without it. */
  userId?: string;
  /**
   * The invitation to create in place of `invite`, for `replaced` and `resent`.
   * Without it, `invite` ends and nothing replaces it.
   */
  replacement?: UserInvite;
  /**
   * The invite extensions that must be registered for the decision to complete:
   * those registered now, and those `invite` carries a payload for.
   */
  extensionKeys: string[];
}
