import { ValueProxy } from "@antelopejs/interface-database";
import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import { USERS_TABLE_NAME, User } from "../tables/users.table";

/**
 * Canonical form of an e-mail address as stored and looked up: accounts are
 * written lowercased, so a lookup must not depend on the caller's casing.
 *
 * @param email The e-mail as typed
 * @returns The trimmed, lowercased e-mail
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Reads and writes accounts. Every tenant shares them, so its model takes no tenant id. */
export class UserModel extends BasicDataModel(User, USERS_TABLE_NAME) {
  /**
   * Get the user by their email, trimmed and lowercased before the lookup
   *
   * @param email The email of the user
   * @returns The user or undefined if not found
   */
  getByEmail(email: string): Promise<User | undefined> {
    return this.table
      .getAll(normalizeEmail(email), "email")
      .nth(0)
      .default(undefined)
      .run()
      .then((res) => (res ? UserModel.fromDatabase(res) : undefined));
  }

  /** The platform owners (`owner` is `true`), not the owners of one tenant. */
  async getOwners(): Promise<User[]> {
    return await this.table
      .filter((user) => user.key("owner").eq(true))
      .run()
      .then((res) =>
        res
          .map((user) => UserModel.fromDatabase(user))
          .filter((user) => user !== undefined),
      );
  }

  /**
   * How many platform owners would remain without some users. Refuse to remove
   * the `owner` flag from those users when it answers 0.
   *
   * @param excludedIds Users to leave out of the count. An empty array counts
   * every platform owner.
   */
  async countOwnersExcluding(excludedIds: string[]): Promise<number> {
    if (excludedIds.length === 0) {
      return this.table
        .filter((user) => user.key("owner").eq(true))
        .count()
        .run();
    }
    return this.table
      .filter((user) =>
        user
          .key("owner")
          .eq(true)
          .and(
            ValueProxy.constant<string[]>(excludedIds)
              .includes(user.key("_id"))
              .not(),
          ),
      )
      .count()
      .run();
  }
}
