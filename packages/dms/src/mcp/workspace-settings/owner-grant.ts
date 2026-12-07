import type { ControllerClass } from "@antelopejs/interface-api";
import {
  AI_ACT_PERMISSION_ID,
  AI_READ_PERMISSION_ID,
} from "@antelopejs/interface-dms/ai";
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
import { AiExclusionsSettingsController } from "../exclusions/page";

/** Last of every resolver, so that no module's resolver takes the grant back. */
export const OWNER_GRANT_ORDER = Number.MAX_SAFE_INTEGER;
const OWNER_GRANT_ID = "dms.workspace-settings.owner-grant";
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

function permissionsOfPage(
  page: ControllerClass,
  tree: Record<string, PermissionTree>,
): string[] {
  const pageId = GetPermissionId(page);
  if (pageId === undefined) return [];
  const node = nodeAt(tree, pageId);
  return withPermissionAncestors([
    pageId,
    ...(node === undefined ? [] : idsUnder(node)),
  ]);
}

/**
 * The permissions a workspace's owners always hold: the Hide fields from AI
 * page, with its own permission, those it sits under, and those of its tables
 * and actions, and "Read through an AI agent" and "Act through an AI agent".
 */
export function workspaceOwnerSettingsPermissions(
  tree: Record<string, PermissionTree> = GetPermissions(),
): string[] {
  return [
    ...new Set([
      ...permissionsOfPage(AiExclusionsSettingsController, tree),
      AI_READ_PERMISSION_ID,
      AI_ACT_PERMISSION_ID,
    ]),
  ];
}

/**
 * Hands a workspace's owners the Hide fields from AI page and both AI agent
 * permissions, whatever their roles hold: whoever owns a workspace decides
 * what of its data AI reads, and acts through an agent as they would
 * themselves. A role previewed by an owner is shaped as for an ordinary
 * member.
 */
export const grantWorkspaceSettingsToOwners: PermissionsResolverFn = async (
  userId,
  tenantId,
  current,
  context,
) => {
  if (context.preview !== undefined || GrantsEveryPermission(current))
    return current;
  const member = await GetModel(TenantMemberModel, tenantId).getByUser(userId);
  if (member?.isTenantOwner !== true) return current;
  return new Set([...current, ...workspaceOwnerSettingsPermissions()]);
};

/** The resolver {@link grantWorkspaceSettingsToOwners} registers as. */
export const WORKSPACE_OWNER_SETTINGS_GRANT: PermissionsResolverInfo = {
  id: OWNER_GRANT_ID,
  resolver: grantWorkspaceSettingsToOwners,
  order: OWNER_GRANT_ORDER,
};
