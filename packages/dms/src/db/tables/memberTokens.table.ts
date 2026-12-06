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

export const memberTokensTableName = "member_tokens";

/**
 * A credential an agent presents to act as one member in one tenant. The row
 * is keyed by the SHA-256 of the secret, which is never stored: deleting the
 * row revokes the token at once.
 */
@RegisterTable(memberTokensTableName, CORE_SCHEMA_NAME)
export class MemberToken extends Table {
  /** SHA-256 of the secret, in hex. */
  @Field("string") declare _id: string;

  @Index()
  @Field("string")
  @Relation({ to: () => User })
  declare userId: string;

  @Field("string") declare tenantId: string;

  @Field("string") declare scope: MemberTokenScope;

  @Index()
  @Field("date")
  declare expiresAt: Date;

  /**
   * The sign-in session the token ends with. A token is bound to a session or
   * to an agent connection; the verifier refuses a row bound to neither.
   */
  @Field("string") declare sessionId?: string;

  /** The agent connection the token ends with, when it was issued through OAuth. */
  @Index()
  @Field("string")
  declare connectionId?: string;

  @Field("date") declare createdAt: Date;

  /** The token's public id: what the audit trail records, never the secret. */
  @Field("string") declare tokenId?: string;

  /** The agent's client the token was issued to. */
  @Field("string") declare client?: string;
}
