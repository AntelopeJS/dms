import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import {
  USER_EXTERNAL_IDENTITIES_TABLE_NAME,
  UserExternalIdentity,
} from "../tables/userExternalIdentities.table";

/**
 * Deterministic row id of a provider account binding. Being the primary key,
 * it is what makes the binding unique — see the table's TSDoc.
 * `linkExternalIdentity` writes this id, so build a lookup id with this
 * function rather than by hand.
 */
export function buildExternalIdentityId(
  provider: string,
  providerAccountId: string,
): string {
  return `${provider}:${providerAccountId}`;
}

/**
 * Reads and writes the provider accounts bound to users. Every tenant shares
 * them, so its model takes no tenant id. Bind an account with
 * `linkExternalIdentity`, which refuses one that another user owns.
 */
export class UserExternalIdentityModel extends BasicDataModel(
  UserExternalIdentity,
  USER_EXTERNAL_IDENTITIES_TABLE_NAME,
) {
  /**
   * Resolve the identity a provider account is bound to.
   *
   * @param provider Provider identifier
   * @param providerAccountId Account identifier on the provider side
   * @returns The bound identity, or undefined when the account is unknown
   */
  async getByProviderAccount(
    provider: string,
    providerAccountId: string,
  ): Promise<UserExternalIdentity | undefined> {
    return await this.get(buildExternalIdentityId(provider, providerAccountId));
  }

  getByUserId(userId: string): Promise<UserExternalIdentity[]> {
    return this.table
      .getAll(userId, "userId")
      .run()
      .then((rows) =>
        rows
          .map((row) => UserExternalIdentityModel.fromDatabase(row))
          .filter((identity) => identity !== undefined),
      );
  }

  /**
   * Unbinds every provider account of a user, as the deletion of an account
   * must. A binding left behind keeps its provider account from being bound to
   * anyone else.
   */
  deleteByUserId(userId: string): Promise<void> {
    return this.table
      .getAll(userId, "userId")
      .delete()
      .run()
      .then(() => undefined);
  }
}
