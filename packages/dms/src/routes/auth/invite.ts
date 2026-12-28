import { HTTPResult, runWithRequestPrincipal } from "@antelopejs/interface-api";
import { assert } from "@antelopejs/interface-api-util";
import { CROSS_INSTANCE } from "@antelopejs/interface-database";
import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  type InviteResolutionReason,
  RoleModel,
  TenantMemberModel,
  type UserInvite,
  UserInviteModel,
} from "@antelopejs/interface-dms/db";
import { InviteResolutionsModel } from "@antelopejs/interface-dms/db/internal/inviteResolutions.model";
import { type User, UserModel } from "@antelopejs/interface-dms/auth/db";
import { fixedAuditPrincipal } from "@antelopejs/interface-dms/internal/audit-principal";
import { loadMemberPermissions } from "@antelopejs/interface-dms/internal/member-permissions";
import { HasPermission } from "@antelopejs/interface-dms/permissions";
import {
  assertInviteReady,
  completeInviteResolution,
  decideInvite,
  loadInviteForAction,
} from "@antelopejs/interface-dms/invite-resolution";

const HTTP_BAD_REQUEST = 400;
const HTTP_INTERNAL_ERROR = 500;
const INVALID_TOKEN_MESSAGE = "error.invalid_token";
const INVITE_EXPIRED_MESSAGE = "error.invite_expired";
const INVITE_REVOKED_MESSAGE = "error.invite_revoked";
const EMAILED_LINK_REQUIRED_MESSAGE = "error.invite_email_link_required";

/** Why a link to an invitation that no longer exists stopped working. */
const RETIRED_INVITE_MESSAGES: Record<InviteResolutionReason, string> = {
  accepted: "error.invite_used",
  cancelled: INVITE_REVOKED_MESSAGE,
  replaced: "error.invite_replaced",
  resent: "error.invite_replaced",
  expired: INVITE_EXPIRED_MESSAGE,
};

export interface ResolvedInvite {
  invite: UserInvite;
  tenantId: string;
}

function isInviteFor(invite: UserInvite, email: string): boolean {
  return invite.email.toLowerCase() === email.toLowerCase();
}

/**
 * The refusal of a token no live invitation holds. Only the holder of the
 * token and its address learns why it was retired: anyone else gets the same
 * answer as for a token that never existed.
 */
async function retiredInviteMessage(
  token: string,
  email: string,
): Promise<string> {
  const resolution = await GetModel(
    InviteResolutionsModel,
    CROSS_INSTANCE,
  ).getForToken(token);
  if (!resolution || !isInviteFor(resolution.invite, email)) {
    return INVALID_TOKEN_MESSAGE;
  }
  return RETIRED_INVITE_MESSAGES[resolution.reason] ?? INVALID_TOKEN_MESSAGE;
}

async function loadLiveInvite(
  token: string,
  email: string,
): Promise<ResolvedInvite> {
  const inviteWithTenant = await GetModel(
    UserInviteModel,
    CROSS_INSTANCE,
  ).getByTokenWithTenant(token);
  if (!inviteWithTenant) {
    throw new HTTPResult(
      HTTP_BAD_REQUEST,
      await retiredInviteMessage(token, email),
    );
  }
  assert(
    isInviteFor(inviteWithTenant.invite, email),
    HTTP_BAD_REQUEST,
    INVALID_TOKEN_MESSAGE,
  );
  return inviteWithTenant;
}

/** Whether the person who sent the invitation could still send it today. */
async function canSenderStillInvite({
  invite,
  tenantId,
}: ResolvedInvite): Promise<boolean> {
  if (!invite.senderPermission) return true;
  const sender =
    invite.invitedBy && (await GetModel(UserModel).get(invite.invitedBy));
  if (!sender) return false;
  const permissions = await loadMemberPermissions(sender, tenantId, {
    memberModel: GetModel(TenantMemberModel, tenantId),
    roleModel: GetModel(RoleModel, tenantId),
  });
  return !!permissions && HasPermission(permissions, invite.senderPermission);
}

/** Resolves an invitation for the joining email; consumption arbitrates its terminal outcome. */
export async function resolveValidInvite(
  token: string,
  email: string,
): Promise<ResolvedInvite> {
  const { invite, tenantId } = await loadLiveInvite(token, email);
  assert(
    new Date(invite.expiresAt) > new Date(),
    HTTP_BAD_REQUEST,
    INVITE_EXPIRED_MESSAGE,
  );
  await assertInviteReady(tenantId, invite);
  assert(
    await canSenderStillInvite({ invite, tenantId }),
    HTTP_BAD_REQUEST,
    INVITE_REVOKED_MESSAGE,
  );
  return { invite, tenantId };
}

/**
 * Persists acceptance before granting membership; adverse decisions never
 * reach effects. The invitation is read again: an admin may have edited it
 * since `resolved` was read, while the joining account was being written.
 */
export async function consumeInvite(
  userModel: UserModel,
  userId: string,
  { tenantId, invite: { _id: inviteId } }: ResolvedInvite,
): Promise<void> {
  const user = await userModel.get(userId);
  assert(user, HTTP_INTERNAL_ERROR, `Joining user not found: ${userId}`);
  const joining = fixedAuditPrincipal({
    tenantId,
    actor: { kind: "user", id: user._id, name: user.name },
    origin: { surface: "dashboard" },
  });
  await runWithRequestPrincipal(joining, async () => {
    const invite = await loadInviteForAction(tenantId, inviteId);
    assert(invite, HTTP_BAD_REQUEST, INVALID_TOKEN_MESSAGE);
    const resolution = await decideInvite({
      tenantId,
      invite,
      reason: "accepted",
      userId,
    });
    await completeInviteResolution(resolution);
  });
}

/**
 * Resolves the invitation an account that proved its password accepts. An
 * account that never validated its address needs the link emailed to it, which
 * proves the address, as a sign-up does.
 */
export async function resolveInviteOfAccount(
  token: string,
  user: User,
): Promise<ResolvedInvite> {
  const resolved = await resolveValidInvite(token, user.email);
  assert(
    user.isValidated || resolved.invite.isLinkEmailed,
    HTTP_BAD_REQUEST,
    EMAILED_LINK_REQUIRED_MESSAGE,
  );
  return resolved;
}

/**
 * Makes a signed-in account a member through an invitation
 * {@link resolveInviteOfAccount} answered, or one its provider proved the
 * address of. It validates the account only when both have the same address.
 *
 * @returns The account as the membership left it
 */
export async function joinThroughInvite(
  userModel: UserModel,
  user: User,
  resolved: ResolvedInvite,
): Promise<User> {
  if (!user.isValidated && isInviteFor(resolved.invite, user.email)) {
    await userModel.update(user._id, {
      isValidated: true,
      validationToken: null,
      validationRequestedAt: null,
    });
  }
  await consumeInvite(userModel, user._id, resolved);
  const joined = await userModel.get(user._id);
  assert(joined, HTTP_INTERNAL_ERROR, `Joined user not found: ${user._id}`);
  return joined;
}
