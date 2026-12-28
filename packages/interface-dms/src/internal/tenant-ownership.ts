import { GetModel } from "@antelopejs/interface-database-decorators";
import type { UserModel } from "../auth/db";
import { TenantMemberModel } from "../db/models/tenantMembers.model";
import type { TenantMember } from "../db/tables/tenantMembers.table";
import { ExecuteHooks, Hook } from "../hooks";
import type { TenantMembershipPatch } from "../tenant-ownership";
import { DEFAULT_TENANT_ID } from "../constants";
import { isSaasMode } from "../utils/saas-mode";
import { inMemberAddTurn } from "./member-add-turn";
import { describeMemberEdit } from "./member-changes";

function buildTenantMemberId(tenantId: string, userId: string): string {
  return `${tenantId}:${userId}`;
}

async function upsertTenantMembership(
  userId: string,
  tenantId: string,
  patch: TenantMembershipPatch,
): Promise<void> {
  const memberModel = GetModel(TenantMemberModel, tenantId);
  const existing = await memberModel.getByUser(userId);
  if (existing) {
    if (patch.deliveryId) return;
    existing.roleIds = patch.roleIds;
    existing.isTenantOwner = patch.isTenantOwner;
    await memberModel.update(existing);
    return;
  }
  try {
    const member: TenantMember = {
      _id: buildTenantMemberId(tenantId, userId),
      userId,
      roleIds: patch.roleIds,
      isTenantOwner: patch.isTenantOwner,
      joinedAt: new Date(),
      invitedBy: patch.invitedBy ?? null,
    };
    if (patch.deliveryId) member.inviteDeliveryId = patch.deliveryId;
    await memberModel.insert(member);
  } catch (insertError) {
    const recheck = await memberModel.getByUser(userId);
    if (!recheck) throw insertError;
    if (patch.deliveryId) return;
    recheck.roleIds = patch.roleIds;
    recheck.isTenantOwner = patch.isTenantOwner;
    await memberModel.update(recheck);
  }
}

/**
 * @internal The write of a `changeTenantMembers` call, which has already
 * announced the change; never call it from anywhere else.
 */
export async function applyAdmittedTenantOwnership(
  userModel: UserModel,
  userId: string,
  tenantId: string,
  patch: TenantMembershipPatch,
): Promise<void> {
  const memberModel = GetModel(TenantMemberModel, tenantId);
  let isNewMember = !(await memberModel.getByUser(userId));
  const write = () => upsertTenantMembership(userId, tenantId, patch);
  if (isNewMember && !patch.deliveryId) {
    const payload = {
      tenantId,
      userId,
      isTenantOwner: patch.isTenantOwner,
    };
    await inMemberAddTurn(
      tenantId,
      async () => {
        const addedMeanwhile = await memberModel.getByUser(userId);
        if (!addedMeanwhile) {
          await ExecuteHooks(Hook.MEMBER_BEING_ADDED, payload);
          return;
        }
        isNewMember = false;
        for (const change of describeMemberEdit(addedMeanwhile, patch)) {
          await ExecuteHooks(Hook.MEMBER_BEING_CHANGED, {
            tenantId,
            ...change,
          });
        }
      },
      write,
    );
  } else {
    await write();
  }
  if (!patch.deliveryId) {
    await mirrorPlatformOwner(userModel, userId, tenantId, patch.isTenantOwner);
  }
  if (isNewMember && !patch.deliveryId) {
    const payload = {
      tenantId,
      userId,
      isTenantOwner: patch.isTenantOwner,
    };
    await ExecuteHooks(Hook.MEMBER_ADDED, payload);
  }
}

/**
 * Outside SaaS mode the default tenant's owners are the platform owners, so
 * this copies `TenantMember.isTenantOwner` on the default tenant onto
 * `users.owner`. It does nothing in SaaS mode (where `users.owner` reflects
 * platform ownership separately, see `RegisterSaasMode`) and outside the
 * default tenant.
 *
 * @internal
 */
export async function mirrorPlatformOwner(
  userModel: UserModel,
  userId: string,
  tenantId: string,
  isTenantOwner: boolean,
): Promise<void> {
  if (tenantId !== DEFAULT_TENANT_ID) return;
  if (await isSaasMode()) return;
  const user = await userModel.get(userId);
  if (!user) return;
  if (user.owner === isTenantOwner) return;
  await userModel.update(userId, { owner: isTenantOwner });
}
