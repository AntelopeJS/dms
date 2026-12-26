import {
  CreationTime,
  Field,
  Index,
  RegisterTable,
  Relation,
  Table,
} from "@antelopejs/interface-database-decorators";
import { TENANT_SCHEMA_NAME } from "../../constants";
import { User } from "../../auth/db/tables/users.table";
import { Role } from "./roles.table";

export const tenantMembersTableName = "tenant_members";

/**
 * The membership of one user in one tenant. The table has one instance per
 * tenant, so a row does not name its tenant. Write it through
 * `changeTenantMembers` only.
 */
@RegisterTable(tenantMembersTableName, TENANT_SCHEMA_NAME)
export class TenantMember extends Table {
  /** Id of the membership, not of the user: `<tenantId>:<userId>`. */
  @Field("string")
  declare _id: string;

  /** Indexed across tenants, to find every tenant a user belongs to. */
  @Index({ crossInstance: true })
  @Field("string")
  @Relation({ to: () => User })
  declare userId: string;

  /** The roles whose permissions make up the member's base permission set. */
  @Field(["string"])
  @Relation({ to: () => Role, many: true })
  declare roleIds: string[];

  /**
   * Whether the member owns the tenant. An owner of the `default` tenant is
   * also a platform owner (`User.owner`), except in SaaS mode.
   */
  @Field("boolean")
  declare isTenantOwner: boolean;

  /** Receipt tying this membership incarnation to its durable invite acceptance. */
  @Field("string")
  declare inviteDeliveryId?: string;

  @CreationTime()
  @Index({ crossInstance: true })
  @Field("date")
  declare joinedAt: Date;

  /**
   * Id of the user who brought the member in, when `applyTenantOwnership` was
   * given one. `null` otherwise, for an accepted invitation too, and once that
   * user is deleted.
   */
  @Index()
  @Field("string")
  @Relation({ to: () => User })
  declare invitedBy: string | null;
}
