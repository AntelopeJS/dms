import {
  Field,
  Index,
  RegisterTable,
  Relation,
  Table,
} from "@antelopejs/interface-database-decorators";
import type { MemberTokenScope } from "@antelopejs/interface-dms/auth";
import { User } from "@antelopejs/interface-dms/auth/db/tables/users.table";
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";

export const agentConnectionsTableName = "agent_connections";

/**
 * A member's grant to one OAuth client of `/dms/mcp`, in one workspace. Its
 * access tokens are member tokens that name it, and its refresh token is
 * stored only as a SHA-256 hash: deleting the row revokes them all at once.
 */
@RegisterTable(agentConnectionsTableName, CORE_SCHEMA_NAME)
export class AgentConnection extends Table {
  @Field("string") declare _id: string;

  @Index()
  @Field("string")
  @Relation({ to: () => User })
  declare userId: string;

  @Index()
  @Field("string")
  declare tenantId: string;

  @Field("string") declare clientId: string;

  /** The client's name as it registered itself: never verified. */
  @Field("string") declare clientName: string;

  @Field("string") declare scope: MemberTokenScope;

  /** SHA-256 of the current refresh token, in hex. */
  @Field("string") declare refreshTokenHash: string;

  /** SHA-256 of the refresh token the last rotation replaced: presenting it again revokes the connection. */
  @Field("string") declare previousRefreshTokenHash?: string | null;

  @Field("date") declare createdAt: Date;

  @Field("date") declare lastUsedAt: Date;

  /** When the refresh token stops working; each refresh moves it forward. */
  @Index()
  @Field("date")
  declare expiresAt: Date;
}
