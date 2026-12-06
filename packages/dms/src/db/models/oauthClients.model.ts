import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import { OAuthClient, oauthClientsTableName } from "../tables";

const LAST_USED_AT_INDEX = "lastUsedAt";
const EPOCH = new Date(0);

export class OAuthClientModel extends BasicDataModel(
  OAuthClient,
  oauthClientsTableName,
) {
  /** Deletes the clients nobody authorized or refreshed through since `threshold`. */
  async deleteIdleSince(threshold: Date): Promise<void> {
    await this.table
      .between(LAST_USED_AT_INDEX, EPOCH, threshold)
      .delete()
      .run();
  }
}
