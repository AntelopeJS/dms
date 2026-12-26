import type { UserModel } from "./auth/db";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { TenantMemberModel } from "./db/models/tenantMembers.model";
import { changeTenantMembers } from "./tenant-members";
import { describeMembershipPatch } from "./internal/member-changes";
import {
  applyAdmittedTenantOwnership,
  mirrorPlatformOwner,
} from "./internal/tenant-ownership";

/** The membership {@link applyTenantOwnership} leaves a user with. */
export interface TenantMembershipPatch {
  /** Replaces the whole list of an existing member. */
  roleIds: string[];
  /** `false` takes the ownership away from an existing owner. */
  isTenantOwner: boolean;
  /**
   * Id of the user who brings the member in. Recorded when the member is added,
   * and ignored for an existing one.
   */
  invitedBy?: string | null;
  /**
   * Durable invite delivery; grants membership without replacing later edits.
   * An existing member is left unchanged, `Hook.MEMBER_BEING_ADDED` and
   * `Hook.MEMBER_ADDED` do not fire, and `User.owner` is not updated.
   */
  deliveryId?: string;
}

/**
 * Adds the user to the tenant, or sets the roles and ownership of an existing
 * member, through `changeTenantMembers`.
 *
 * `Hook.MEMBER_BEING_CHANGED` fires before any write and can refuse it. For a
 * user who was not a member, `Hook.MEMBER_BEING_ADDED` fires before the write
 * and `Hook.MEMBER_ADDED` after it. On the `default` tenant, the ownership is
 * copied to `User.owner`, except in SaaS mode.
 *
 * It does not authorize the caller, and it does not check that the tenant keeps
 * an owner.
 */
export async function applyTenantOwnership(
  userModel: UserModel,
  userId: string,
  tenantId: string,
  patch: TenantMembershipPatch,
): Promise<void> {
  await changeTenantMembers(tenantId, async () => {
    const existing = await GetModel(TenantMemberModel, tenantId).getByUser(
      userId,
    );
    return {
      changes: describeMembershipPatch(existing, userId, patch),
      write: () =>
        applyAdmittedTenantOwnership(userModel, userId, tenantId, patch),
    };
  });
}

/**
 * Copies a member's new ownership of the `default` tenant to `User.owner`. Does
 * nothing for another tenant, or in SaaS mode. Call it after a write that
 * changes the ownership without {@link applyTenantOwnership}, which does it.
 */
export async function syncPlatformOwnerOnTenantOwnerChange(
  userModel: UserModel,
  userId: string,
  tenantId: string,
  nextIsTenantOwner: boolean,
): Promise<void> {
  await mirrorPlatformOwner(userModel, userId, tenantId, nextIsTenantOwner);
}

/**
 * Clears `User.owner` once an owner of the `default` tenant is removed from it.
 * Does nothing for a member who was not an owner, for another tenant, or in
 * SaaS mode. Call it after you remove a member.
 */
export async function clearPlatformOwnerOnMemberRemoval(
  userModel: UserModel,
  userId: string,
  tenantId: string,
  removedMemberWasTenantOwner: boolean,
): Promise<void> {
  if (!removedMemberWasTenantOwner) return;
  await mirrorPlatformOwner(userModel, userId, tenantId, false);
}
