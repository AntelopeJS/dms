import {
  Field,
  Index,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";

export const declaredRolesTableName = "declared_roles";

/**
 * What the DMS last wrote for a role a module declares (`DeclareRoles`), in
 * one tenant. The role is still the declared one while it hashes to
 * `fingerprint`; an administrator's change makes it differ. The row outlives
 * the role, so a declared role an administrator deleted is not made again.
 */
@RegisterTable(declaredRolesTableName, CORE_SCHEMA_NAME)
export class DeclaredRole extends Table {
  /** `<tenant id>:<role key>`, the same on every replica. */
  @Field("string") declare _id: string;

  @Index() @Field("string") declare tenantId: string;

  @Field("string") declare key: string;

  @Field("string") declare roleId: string;

  @Field("string") declare fingerprint: string;

  @Field("date") declare writtenAt: Date;
}
