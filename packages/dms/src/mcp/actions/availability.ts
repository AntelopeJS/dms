import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  AI_ACT_PERMISSION_ID,
  AI_READ_PERMISSION_ID,
} from "@antelopejs/interface-dms/ai";
import { RoleModel, TenantMemberModel } from "@antelopejs/interface-dms/db";
import { loadMemberPermissions } from "@antelopejs/interface-dms/internal/member-permissions";
import {
  HasPermission,
  RegisterPermission,
} from "@antelopejs/interface-dms/permissions";
import { aiConfig, structureOnly } from "../../config";
import type { McpMember } from "../member";

/**
 * Registers "Read through an AI agent" and "Act through an AI agent", each
 * grantable to any role. Owners hold both through the owner grant, platform
 * owners through `*`.
 */
export function registerAiPermissions(): void {
  RegisterPermission(AI_READ_PERMISSION_ID, {
    id: AI_READ_PERMISSION_ID,
    title: "$page.settings.ai_agents.permission.read_title",
    description: "$page.settings.ai_agents.permission.read_description",
    icon: "i-ph-eye",
  });
  RegisterPermission(AI_ACT_PERMISSION_ID, {
    id: AI_ACT_PERMISSION_ID,
    title: "$page.settings.ai_agents.permission.act_title",
    description: "$page.settings.ai_agents.permission.act_description",
    icon: "i-ph-robot",
  });
}

/** The member's effective permissions in their tenant, as the routes compute them. */
export async function permissionsOf(member: McpMember): Promise<Set<string>> {
  const { user, tenantId } = member;
  const permissions = await loadMemberPermissions(user, tenantId, {
    memberModel: GetModel(TenantMemberModel, tenantId),
    roleModel: GetModel(RoleModel, tenantId),
  });
  return permissions ?? new Set();
}

/** Whether the member holds "Read through an AI agent" now. Read anew on every request. */
export async function mayRead(member: McpMember): Promise<boolean> {
  return HasPermission(await permissionsOf(member), AI_READ_PERMISSION_ID);
}

/**
 * Whether the member may use the action tools now: the Act capability is on
 * and Read reaches rows (in `structure` a proposal's preview would name rows
 * and their values), they hold "Act through an AI agent", and an agent
 * connection was granted `read-write`. Read anew on every request.
 */
export async function mayAct(member: McpMember): Promise<boolean> {
  if (member.binding.kind === "connection" && member.scope !== "read-write") {
    return false;
  }
  if (!aiConfig().actions || structureOnly()) return false;
  return HasPermission(await permissionsOf(member), AI_ACT_PERMISSION_ID);
}
