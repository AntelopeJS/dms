import {
  CreationTime,
  Field,
  Index,
  RegisterTable,
  Table,
  UpdateTime,
} from "@antelopejs/interface-database-decorators";
import { CORE_SCHEMA_NAME } from "../../constants";

export const tenantsTableName = "tenants";

/** Index group that orders tenants by `createdAt`, then `_id`, so ties page stably. */
export const TENANT_CREATED_AT_THEN_ID_INDEX = "createdAtThenId";

/** A tenant of the backend. The table has a single instance for all of them. */
@RegisterTable(tenantsTableName, CORE_SCHEMA_NAME)
export class Tenant extends Table {
  /**
   * Declared before `_id`: the index group lists its fields in declaration
   * order, and the sort must read `createdAt` first.
   */
  @CreationTime()
  @Index()
  @Index({ group: TENANT_CREATED_AT_THEN_ID_INDEX })
  @Field("date")
  declare createdAt: Date;

  /**
   * The tenant id that `GetModel` takes for a table with one instance per
   * tenant.
   */
  @Index({ group: TENANT_CREATED_AT_THEN_ID_INDEX })
  @Field("string")
  declare _id: string;

  /** Display name. Invitation emails use it as the workspace name. */
  @Field("string")
  declare name: string;

  /** True while default tenant provisioning must be retried. Absent means provisioned. */
  @Field("boolean")
  declare provisioningPending?: boolean;

  /** The process holding the provisioning lease. Empty means the lease is free. */
  @Field("string")
  declare provisioningHolder?: string | null;

  /**
   * Replaced by every claim, renewal and release of the provisioning lease, so
   * a holder that stopped is one whose token stopped changing. Undeclared
   * because a first claim expects it absent, which PostgreSQL cannot tell apart
   * from null on a declared column.
   */
  declare provisioningRevision?: string;

  @UpdateTime()
  @Index()
  @Field("date")
  declare updatedAt: Date;
}
