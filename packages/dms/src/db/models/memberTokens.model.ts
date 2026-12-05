import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import { MemberToken, memberTokensTableName } from "../tables";

const EXPIRES_AT_INDEX = "expiresAt";
const EPOCH = new Date(0);

export class MemberTokenModel extends BasicDataModel(
  MemberToken,
  memberTokensTableName,
) {
  /** Deletes the tokens that expired before `now`, so dead rows do not pile up. */
  async deleteExpiredBefore(now: Date): Promise<void> {
    await this.table.between(EXPIRES_AT_INDEX, EPOCH, now).delete().run();
  }
}
