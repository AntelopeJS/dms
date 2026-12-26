import {
  CreationTime,
  Field,
  Index,
  RegisterTable,
  Table,
  UpdateTime,
} from "@antelopejs/interface-database-decorators";
import { TENANT_SCHEMA_NAME } from "../../constants";

export const ROLES_TABLE_NAME = "roles";

/**
 * A role of one tenant. The table has one instance per tenant, so a row does
 * not name its tenant.
 */
@RegisterTable(ROLES_TABLE_NAME, TENANT_SCHEMA_NAME)
export class Role extends Table {
  /** Listed in `TenantMember.roleIds` and `UserInvite.roles_ids`. */
  @Field("string")
  declare _id: string;

  @Index()
  @CreationTime()
  @Field("date")
  declare createdAt: Date;

  @Index()
  @UpdateTime()
  @Field("date")
  declare updatedAt: Date;

  @Index()
  @Field("string")
  declare name: string;

  /** What the role is for, shown in the roles editor. Absent on older rows. */
  @Field("string")
  declare description?: string | null;

  /**
   * Ids of the permissions the role grants. One counts for nothing without the
   * ids it sits under and its dependencies, which the DMS adds when it saves a
   * role. A stored `*` grants nothing.
   */
  @Field(["string"])
  declare permissions: string[];
}
