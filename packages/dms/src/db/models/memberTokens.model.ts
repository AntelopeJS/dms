import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import { MemberToken, memberTokensTableName } from "../tables";

const EXPIRES_AT_INDEX = "expiresAt";
const CONNECTION_ID_INDEX = "connectionId";
const USER_ID_INDEX = "userId";
const EPOCH = new Date(0);

export class MemberTokenModel extends BasicDataModel(
  MemberToken,
  memberTokensTableName,
) {
  /** Deletes the tokens that expired before `now`, so dead rows do not pile up. */
  async deleteExpiredBefore(now: Date): Promise<void> {
    await this.table.between(EXPIRES_AT_INDEX, EPOCH, now).delete().run();
  }

  /** Deletes every token of a user. */
  async purgeUser(userId: string): Promise<void> {
    await this.table.getAll(userId, USER_ID_INDEX).delete().run();
  }

  /** Deletes every token issued to the agent connection. */
  async deleteByConnection(connectionId: string): Promise<void> {
    await this.table.getAll(connectionId, CONNECTION_ID_INDEX).delete().run();
  }
}
