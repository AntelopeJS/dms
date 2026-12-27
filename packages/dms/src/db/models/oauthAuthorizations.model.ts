import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import { OAuthAuthorization, oauthAuthorizationsTableName } from "../tables";

/** What the member's approval writes onto a pending authorization. */
export type AuthorizationAnswer = Pick<
  OAuthAuthorization,
  "userId" | "tenantId" | "scope" | "codeHash" | "expiresAt"
>;

const EXPIRES_AT_INDEX = "expiresAt";
const EPOCH = new Date(0);

export class OAuthAuthorizationModel extends BasicDataModel(
  OAuthAuthorization,
  oauthAuthorizationsTableName,
) {
  /**
   * Records the member's approval, only if the request was not answered yet:
   * of two approvals, one wins.
   *
   * @returns Whether this call answered it
   */
  async answer(
    authorizationId: string,
    answer: AuthorizationAnswer,
  ): Promise<boolean> {
    const modified = await this.table
      .getAll(authorizationId)
      .filter((row) => row.key("answered").eq(false))
      .update({ ...answer, answered: true })
      .run();
    return modified > 0;
  }

  /**
   * Marks the authorization's code spent, only if it was not: of two
   * exchanges of one code, one wins.
   *
   * @returns Whether this call spent it
   */
  async spendCode(authorizationId: string, codeHash: string): Promise<boolean> {
    const modified = await this.table
      .getAll(authorizationId)
      .filter((row) => row.key("codeHash").eq(codeHash))
      .filter((row) => row.key("used").eq(false))
      .update({ used: true })
      .run();
    return modified > 0;
  }

  /**
   * Links the connection the authorization's code opened.
   *
   * @returns Whether the authorization still stands, false once it was revoked
   */
  async linkConnection(
    authorizationId: string,
    connectionId: string,
  ): Promise<boolean> {
    const modified = await this.table
      .getAll(authorizationId)
      .update({ connectionId })
      .run();
    return modified > 0;
  }

  /** Deletes every authorization a user approved. */
  async purgeUser(userId: string): Promise<void> {
    await this.table
      .filter((row) => row.key("userId").eq(userId))
      .delete()
      .run();
  }

  /** Deletes the authorizations that expired before `now`, answered or not. */
  async deleteExpiredBefore(now: Date): Promise<void> {
    await this.table.between(EXPIRES_AT_INDEX, EPOCH, now).delete().run();
  }
}
