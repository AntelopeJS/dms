import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import { DeclaredRole, declaredRolesTableName } from "../tables";

export class DeclaredRoleModel extends BasicDataModel(
  DeclaredRole,
  declaredRolesTableName,
) {
  /** The records of one tenant. */
  async listForTenant(tenantId: string): Promise<DeclaredRole[]> {
    const rows = await this.table.getAll(tenantId, "tenantId").run();
    return rows.flatMap((row) => DeclaredRoleModel.fromDatabase(row) ?? []);
  }

  /** Drops the records of a deleted tenant. */
  async deleteForTenant(tenantId: string): Promise<void> {
    await this.table.getAll(tenantId, "tenantId").delete().run();
  }
}
