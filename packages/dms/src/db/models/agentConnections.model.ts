import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import type { MemberTokenScope } from "@antelopejs/interface-dms/auth";
import { AgentConnection, agentConnectionsTableName } from "../tables";

const EXPIRES_AT_INDEX = "expiresAt";
const EPOCH = new Date(0);

/** What a refresh rotation writes when the presented token is the current one. */
export interface RefreshRotation {
  presentedHash: string;
  nextHash: string;
  scope: MemberTokenScope;
  now: Date;
  expiresAt: Date;
}

export class AgentConnectionModel extends BasicDataModel(
  AgentConnection,
  agentConnectionsTableName,
) {
  /**
   * Replaces the connection's refresh token, only while `presentedHash` is
   * still its current one: of two refreshes with the same token, one wins.
   *
   * @returns Whether the rotation happened
   */
  async rotateRefreshToken(
    connectionId: string,
    rotation: RefreshRotation,
  ): Promise<boolean> {
    const modified = await this.table
      .getAll(connectionId)
      .filter((row) => row.key("refreshTokenHash").eq(rotation.presentedHash))
      .update({
        refreshTokenHash: rotation.nextHash,
        previousRefreshTokenHash: rotation.presentedHash,
        scope: rotation.scope,
        lastUsedAt: rotation.now,
        expiresAt: rotation.expiresAt,
      })
      .run();
    return modified > 0;
  }

  listByUser(userId: string): Promise<AgentConnection[]> {
    return this.getBy("userId", userId);
  }

  /** Deletes every connection of a user. */
  async purgeUser(userId: string): Promise<void> {
    await this.table.getAll(userId, "userId").delete().run();
  }

  /** Deletes the connections whose refresh token expired before `now`. */
  async deleteExpiredBefore(now: Date): Promise<void> {
    await this.table.between(EXPIRES_AT_INDEX, EPOCH, now).delete().run();
  }
}
