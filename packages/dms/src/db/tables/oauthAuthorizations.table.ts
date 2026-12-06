import {
  Field,
  Index,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import type { MemberTokenScope } from "@antelopejs/interface-dms/auth";
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";

export const oauthAuthorizationsTableName = "oauth_authorizations";

/**
 * One authorization request of the code flow, from `/dms/oauth/authorize`
 * until its code is exchanged. The member's answer fills `userId`,
 * `tenantId`, `scope` and `codeHash`; the code is stored only as a SHA-256
 * hash and is spent once.
 */
@RegisterTable(oauthAuthorizationsTableName, CORE_SCHEMA_NAME)
export class OAuthAuthorization extends Table {
  @Field("string") declare _id: string;

  @Field("string") declare clientId: string;

  /** The redirect URI exactly as the authorization request sent it. */
  @Field("string") declare redirectUri: string;

  @Field("string") declare state?: string | null;

  /** The S256 PKCE challenge. */
  @Field("string") declare codeChallenge: string;

  @Field("string") declare requestedScope: MemberTokenScope;

  @Field("date") declare createdAt: Date;

  @Index()
  @Field("date")
  declare expiresAt: Date;

  /** Set once the member approved the request: it cannot be approved twice. */
  @Field("boolean") declare answered: boolean;

  @Field("string") declare userId?: string | null;

  @Field("string") declare tenantId?: string | null;

  @Field("string") declare scope?: MemberTokenScope | null;

  @Field("string") declare codeHash?: string | null;

  /** Set when the code is exchanged; a second exchange revokes the connection it opened. */
  @Field("boolean") declare used: boolean;

  @Field("string") declare connectionId?: string | null;
}
