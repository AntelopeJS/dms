import {
  Field,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { TENANT_SCHEMA_NAME } from "../../constants";

/** @internal */
export const tenantLifecycleTableName = "tenant_lifecycle";

/**
 * Permanent closure and active invocations share one atomic tenant-local revision.
 *
 * @internal
 */
@RegisterTable(tenantLifecycleTableName, TENANT_SCHEMA_NAME)
export class TenantLifecycle extends Table {
  @Field("string") declare _id: string;
  @Field("string") declare revision: string;
  @Field("boolean") declare closed: boolean;
  @Field(["string"]) declare activeAttemptIds: string[];
  @Field("string") declare barrierId?: string | null;
  /** The member addition whose turn it is, of those admitted at once. */
  @Field("string") declare memberAddId?: string | null;
  /** The edit of a member or an invitation whose turn it is, of those admitted at once. */
  @Field("string") declare membershipEditId?: string | null;
  /** The removal or ownership change whose turn it is, of those admitted at once. */
  @Field("string") declare ownerChangeId?: string | null;
}
