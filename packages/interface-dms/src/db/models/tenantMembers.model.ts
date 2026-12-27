import { ValueProxy } from "@antelopejs/interface-database";
import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import { getRowInstance } from "../../utils/internal/row-instance";
import { readSharedMember } from "../internal/shared-member";
import { TenantMember, tenantMembersTableName } from "../tables";

/**
 * The members of the tenant `GetModel(TenantMemberModel, tenantId)` is given,
 * or of every tenant with `CROSS_INSTANCE`. Write rows through
 * `changeTenantMembers`: a write made here skips the tenant's lifecycle and the
 * member hooks.
 */
export class TenantMemberModel extends BasicDataModel(
  TenantMember,
  tenantMembersTableName,
) {
  /** The membership of a user, or `undefined` when they are not a member. */
  async getByUser(userId: string): Promise<TenantMember | undefined> {
    const result = await readSharedMember(this.database, userId, () =>
      this.table.getAll(userId, "userId").nth(0).default(undefined).run(),
    );
    return result ? TenantMemberModel.fromDatabase(result) : undefined;
  }

  /**
   * Whether the user is a member of the tenant, or of any tenant on a
   * `CROSS_INSTANCE` model.
   */
  async existsByUser(userId: string): Promise<boolean> {
    const count = await this.table.getAll(userId, "userId").count().run();
    return count > 0;
  }

  /** The owners of the tenant, the one who joined first at the head. */
  async listOwners(): Promise<TenantMember[]> {
    const rows = await this.table
      .filter((row) => row.key("isTenantOwner").eq(true))
      .orderBy("joinedAt", "asc")
      .run();
    return rows
      .map((row) => TenantMemberModel.fromDatabase(row))
      .filter((member): member is TenantMember => member !== undefined);
  }

  /**
   * The memberships of a user, the first tenant they joined at the head. Call
   * it on a `CROSS_INSTANCE` model: a row read for one tenant does not carry
   * the tenant id, and the call throws.
   */
  async listByUserWithTenantIds(
    userId: string,
  ): Promise<Array<{ tenantId: string; member: TenantMember }>> {
    const rows = await this.table
      .getAll(userId, "userId")
      .orderBy("joinedAt", "asc")
      .run();
    const result: Array<{ tenantId: string; member: TenantMember }> = [];
    for (const row of rows) {
      const member = TenantMemberModel.fromDatabase(row);
      if (!member) continue;
      result.push({ tenantId: getRowInstance(row), member });
    }
    return result;
  }

  /**
   * The membership of a user in the first tenant they joined, or `undefined`
   * when they belong to none. Call it on a `CROSS_INSTANCE` model: a row read
   * for one tenant does not carry the tenant id, and the call throws.
   */
  async getOldestByUser(
    userId: string,
  ): Promise<{ tenantId: string; member: TenantMember } | undefined> {
    const row = await this.table
      .getAll(userId, "userId")
      .orderBy("joinedAt", "asc")
      .nth(0)
      .default(undefined)
      .run();
    if (!row) return undefined;
    const member = TenantMemberModel.fromDatabase(row);
    if (!member) return undefined;
    return { tenantId: getRowInstance(row), member };
  }

  /**
   * How many owners the tenant keeps without the given users. An empty list
   * counts every owner.
   */
  async countOwnersExcluding(excludedUserIds: string[]): Promise<number> {
    if (excludedUserIds.length === 0) {
      return this.table
        .filter((row) => row.key("isTenantOwner").eq(true))
        .count()
        .run();
    }
    return this.table
      .filter((row) =>
        row
          .key("isTenantOwner")
          .eq(true)
          .and(
            ValueProxy.constant<string[]>(excludedUserIds)
              .includes(row.key("userId"))
              .not(),
          ),
      )
      .count()
      .run();
  }
}
