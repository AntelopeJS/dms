import {
  Field,
  Index,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";

export const oauthClientsTableName = "oauth_clients";

/**
 * A public OAuth client of `/dms/mcp`, registered by itself through dynamic
 * client registration (RFC 7591). It holds no secret; what it says about
 * itself is shown to the member as unverified.
 */
@RegisterTable(oauthClientsTableName, CORE_SCHEMA_NAME)
export class OAuthClient extends Table {
  /** The `client_id`. */
  @Field("string") declare _id: string;

  @Field("string") declare clientName: string;

  @Field(["string"]) declare redirectUris: string[];

  @Field("date") declare createdAt: Date;

  /** Last authorization or refresh through the client: the sweep deletes clients idle long past any connection. */
  @Index()
  @Field("date")
  declare lastUsedAt: Date;
}
