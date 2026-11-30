import { Logging } from "@antelopejs/interface-core/logging";
import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  RoleModel,
  TenantMemberModel,
  UserInviteModel,
} from "@antelopejs/interface-dms/db";
import { Hook, RegisterHook } from "@antelopejs/interface-dms/hooks";
import { closeTenantLifecycleAdmission } from "@antelopejs/interface-dms/tenant-lifecycle";
import { AuditEventModel } from "../db/models";
import { deleteAllExportsForTenant } from "../utils";

async function deleteAllRowsForTenant(
  modelClass: Parameters<typeof GetModel>[0],
  tenantId: string,
): Promise<void> {
  const scopedModel = GetModel(modelClass, tenantId);
  await scopedModel.table.delete().run();
}

async function cleanupTenantData(tenantId: string): Promise<void> {
  await closeTenantLifecycleAdmission(tenantId);
  await deleteAllRowsForTenant(TenantMemberModel, tenantId);
  await deleteAllRowsForTenant(UserInviteModel, tenantId);
  await deleteAllRowsForTenant(RoleModel, tenantId);
  await deleteAllExportsForTenant(tenantId);
  await GetModel(AuditEventModel, tenantId).purgeAll();
}

export function registerTenantDeletedCleanup(): void {
  RegisterHook(Hook.TENANT_DELETED, async (tenantId: string) => {
    try {
      await cleanupTenantData(tenantId);
    } catch (error) {
      Logging.Error(
        `[dms] tenant-deleted cleanup failed for tenant '${tenantId}':`,
        error,
      );
      throw error;
    }
    return undefined;
  });
}
