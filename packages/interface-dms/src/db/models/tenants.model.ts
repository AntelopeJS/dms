import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import { Tenant, tenantsTableName } from "../tables";

/**
 * Every tenant of the backend. Get it with `GetModel(TenantModel)`, without a
 * tenant id: the table has a single instance.
 */
export class TenantModel extends BasicDataModel(Tenant, tenantsTableName) {
  /** The tenants that exist among `ids`, in no particular order. */
  async getMany(ids: string[]): Promise<Tenant[]> {
    if (ids.length === 0) return [];
    const rows = await this.table.getAll(ids).run();
    return rows
      .map((row) => TenantModel.fromDatabase(row))
      .filter((tenant): tenant is Tenant => tenant !== undefined);
  }
}
