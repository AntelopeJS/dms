import { GetModel } from "@antelopejs/interface-database-decorators";
import type { TenantTokenInput } from "@antelopejs/interface-dms/auth";
import type { Action } from "@antelopejs/interface-dms/component";
import { TenantMemberModel } from "@antelopejs/interface-dms/db";
import * as guardsImpl from "../../implementations/dms/guards";
import * as dmsAuthImpl from "../../implementations/dms-auth";
import {
  createRole,
  type RoleEditorPermissionNode,
} from "../../pages/permissions";

export function findRoleEditorNode(
  nodes: RoleEditorPermissionNode[],
  id: string,
): RoleEditorPermissionNode | undefined {
  for (const node of nodes) {
    if (node.id === id) return node;
    const found = findRoleEditorNode(node.children ?? [], id);
    if (found) return found;
  }
  return undefined;
}

export async function memberWithRole(
  tenantId: string,
  userId: string,
  permissions: string[],
): Promise<void> {
  const roleId = await createRole(
    { tenantId, permissions: new Set(["*"]) },
    {
      name: userId,
      description: "",
      permissions,
    },
  );
  await GetModel(TenantMemberModel, tenantId).insert({
    _id: userId,
    userId,
    roleIds: [roleId],
    isTenantOwner: false,
    joinedAt: new Date(),
    invitedBy: null,
  });
}

export async function guardedAction(
  tenantId: string,
  action: Action,
  userId: string,
): ReturnType<typeof guardsImpl.internal.AuthUserWithPermissionValidator> {
  const previousValidator = dmsAuthImpl.internal.AuthUserValidator;
  Object.defineProperty(dmsAuthImpl.internal, "AuthUserValidator", {
    configurable: true,
    value: async () => ({ _id: userId }),
  });
  try {
    const token: TenantTokenInput = {
      id: userId,
      rawToken: `${userId}-token`,
      tenantId,
    };
    return await guardsImpl.internal.AuthUserWithPermissionValidator(
      action,
      token,
      { bypassTenantAccessGate: true },
    );
  } finally {
    Object.defineProperty(dmsAuthImpl.internal, "AuthUserValidator", {
      configurable: true,
      value: previousValidator,
    });
  }
}
