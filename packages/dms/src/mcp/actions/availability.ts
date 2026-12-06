import { GetModel } from "@antelopejs/interface-database-decorators";
import { RoleModel, TenantMemberModel } from "@antelopejs/interface-dms/db";
import {
  GetEffectiveUserPermissions,
  HasPermission,
  RegisterPermission,
} from "@antelopejs/interface-dms/permissions";
import { SystemStateModel } from "../../db";
import type { McpMember } from "../member";
import { ACT_PERMISSION_ID } from "./constants";

/** Registers the act permission, grantable to any role; owners hold it through `*`. */
export function registerActPermission(): void {
  RegisterPermission(ACT_PERMISSION_ID, {
    id: ACT_PERMISSION_ID,
    title: "$page.settings.agent_actions.permission_title",
    description: "$page.settings.agent_actions.permission_description",
    icon: "i-ph-robot",
  });
}

/** Whether an owner has turned agent actions on for the whole platform. */
export async function agentActionsEnabled(): Promise<boolean> {
  const state = await GetModel(SystemStateModel).getConfig();
  return state?.agent_actions_enabled === true;
}

/** The member's effective permissions in their tenant, as the routes compute them. */
export async function permissionsOf(member: McpMember): Promise<Set<string>> {
  const userId = String(member.user._id);
  const tenantMember = await GetModel(
    TenantMemberModel,
    member.tenantId,
  ).getByUser(userId);
  return GetEffectiveUserPermissions(
    member.user,
    member.tenantId,
    tenantMember?.roleIds ?? [],
    GetModel(RoleModel, member.tenantId),
  );
}

/**
 * Whether the member may use the action tools now: the switch is on and they
 * hold the act permission, and an agent connection was granted `read-write`.
 * Read anew on every request.
 */
export async function mayAct(member: McpMember): Promise<boolean> {
  if (member.binding.kind === "connection" && member.scope !== "read-write") {
    return false;
  }
  if (!(await agentActionsEnabled())) return false;
  return HasPermission(await permissionsOf(member), ACT_PERMISSION_ID);
}
