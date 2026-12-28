import type { RoleModel, TenantMemberModel } from "../db";
import { withSharedMember } from "../db/internal/shared-member";
import { GetEffectiveUserPermissions } from "../permissions";
import type { PermissionsResolverContext } from "../permissions-resolver";

/**
 * The tenant's models a caller's permissions are read through.
 *
 * @internal
 */
export interface MemberPermissionModels {
  memberModel: TenantMemberModel;
  roleModel: RoleModel;
}

/**
 * The effective permissions of a signed-in user in a tenant, or `undefined`
 * when they are neither its member nor a platform owner. Such a caller holds
 * nothing there, not even what every member is granted.
 *
 * @internal
 */
export async function loadMemberPermissions(
  user: { _id: string; owner?: boolean },
  tenantId: string,
  { memberModel, roleModel }: MemberPermissionModels,
  context?: PermissionsResolverContext,
): Promise<Set<string> | undefined> {
  return withSharedMember({ userId: user._id, tenantId }, async () => {
    const member = await memberModel.getByUser(user._id);
    if (!member && user.owner !== true) return undefined;
    return GetEffectiveUserPermissions(
      user,
      tenantId,
      member?.roleIds ?? [],
      roleModel,
      context,
    );
  });
}
