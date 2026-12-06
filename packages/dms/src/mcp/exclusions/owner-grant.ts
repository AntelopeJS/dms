import { GetModel } from "@antelopejs/interface-database-decorators";
import { TenantMemberModel } from "@antelopejs/interface-dms/db";
import { withPermissionAncestors } from "@antelopejs/interface-dms/internal/permission-ids";
import { GetPermissionId } from "@antelopejs/interface-dms/page";
import type {
  PermissionsResolverFn,
  PermissionsResolverInfo,
} from "@antelopejs/interface-dms/permissions-resolver";
import {
  GrantsEveryPermission,
  type PermissionTree,
} from "@antelopejs/interface-dms/permissions";
import { GetPermissions } from "../../implementations/dms/permissions";
import { ownValue } from "../../utils/own-value";
import { AiExclusionsSettingsController } from "./page";

/** Last of every resolver, so that no module's resolver takes the grant back. */
export const OWNER_GRANT_ORDER = Number.MAX_SAFE_INTEGER;
const OWNER_GRANT_ID = "dms.ai-exclusions.owner-grant";
const ID_SEPARATOR = ".";

function nodeAt(
  tree: Record<string, PermissionTree>,
  id: string,
): PermissionTree | undefined {
  let level = tree;
  let node: PermissionTree | undefined;
  for (const part of id.split(ID_SEPARATOR)) {
    node = ownValue(level, part);
    if (node === undefined) return undefined;
    level = node.children;
  }
  return node;
}

function idsUnder(node: PermissionTree): string[] {
  const own = node.data === undefined ? [] : [node.data.id];
  return [...own, ...Object.values(node.children).flatMap(idsUnder)];
}

/**
 * The permissions of the Hide fields from AI page: its own, those it sits
 * under, and those of its tables and actions.
 */
export function aiExclusionsPermissions(
  tree: Record<string, PermissionTree> = GetPermissions(),
): string[] {
  const pageId = GetPermissionId(AiExclusionsSettingsController);
  if (pageId === undefined) return [];
  const node = nodeAt(tree, pageId);
  return withPermissionAncestors([
    pageId,
    ...(node === undefined ? [] : idsUnder(node)),
  ]);
}

/**
 * Hands a workspace's owners the Hide fields from AI page, whatever their
 * roles hold: whoever owns a workspace decides what of its data AI reads.
 * A role previewed by an owner is shaped as for an ordinary member.
 */
export const grantAiExclusionsToOwners: PermissionsResolverFn = async (
  userId,
  tenantId,
  current,
  context,
) => {
  if (context.preview !== undefined || GrantsEveryPermission(current))
    return current;
  const member = await GetModel(TenantMemberModel, tenantId).getByUser(userId);
  if (member?.isTenantOwner !== true) return current;
  return new Set([...current, ...aiExclusionsPermissions()]);
};

/** The resolver {@link grantAiExclusionsToOwners} registers as. */
export const AI_EXCLUSIONS_OWNER_GRANT: PermissionsResolverInfo = {
  id: OWNER_GRANT_ID,
  resolver: grantAiExclusionsToOwners,
  order: OWNER_GRANT_ORDER,
};
