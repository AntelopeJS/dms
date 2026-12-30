import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import { ROLES_TABLE_NAME, Role } from "../tables/roles.table";

/** The roles of the tenant `GetModel(RoleModel, tenantId)` is given. */
export class RoleModel extends BasicDataModel(Role, ROLES_TABLE_NAME) {
  /** The role of that name, or undefined if none exists. */
  getByName(name: string): Promise<Role | undefined> {
    return this.table
      .getAll(name, "name")
      .nth(0)
      .default(undefined)
      .run()
      .then((res) => (res ? RoleModel.fromDatabase(res) : undefined));
  }
}
