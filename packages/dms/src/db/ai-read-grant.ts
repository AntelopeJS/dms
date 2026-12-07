import { GetModel } from "@antelopejs/interface-database-decorators";
import { AI_READ_PERMISSION_ID } from "@antelopejs/interface-dms/ai";
import { RoleModel, TenantModel } from "@antelopejs/interface-dms/db";
import { Logging } from "@antelopejs/interface-core/logging";
import { SystemStateModel } from "./models";

const TENANT_ID_FIELD = "_id";

async function grantInTenant(tenantId: string): Promise<void> {
  const roles = GetModel(RoleModel, tenantId);
  for (const role of await roles.getAll()) {
    if (role.permissions.includes(AI_READ_PERMISSION_ID)) continue;
    await roles.update(role._id, {
      permissions: [...role.permissions, AI_READ_PERMISSION_ID],
    });
  }
}

/**
 * Gives every role of every workspace "Read through an AI agent", once, so
 * the members whose agents read before the permission existed keep reading
 * until an owner takes it from a role. A start after the first finds the
 * date it ran and changes nothing; a start that stopped halfway, or could not
 * write a workspace's roles, runs again and adds it only where it is
 * missing. A failure never stops the start.
 */
export async function grantAiReadToExistingRoles(): Promise<void> {
  const systemState = GetModel(SystemStateModel);
  const state = await systemState.getConfig();
  if (state === undefined || state.ai_read_granted_at !== undefined) return;
  const tenants = await GetModel(TenantModel)
    .table.pluck(TENANT_ID_FIELD)
    .run();
  let failed = 0;
  for (const { _id } of tenants) {
    try {
      await grantInTenant(_id);
    } catch (error) {
      failed += 1;
      Logging.Error(
        `[DMS] Could not give the roles of workspace ${_id} "Read through an AI agent"; the next start tries again.`,
        error,
      );
    }
  }
  if (failed > 0) return;
  await systemState.update(state._id, { ai_read_granted_at: new Date() });
}
