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
 * client registration (RFC 7591), or read from the metadata document its
 * `client_id` URL names. It holds no secret; what it says about itself is
 * shown to the member as unverified.
 */
@RegisterTable(oauthClientsTableName, CORE_SCHEMA_NAME)
export class OAuthClient extends Table {
  /** The `client_id`: a UUID for a registered client, the document's URL for a document client. */
  @Field("string") declare _id: string;

  @Field("string") declare clientName: string;

  @Field(["string"]) declare redirectUris: string[];

  @Field("date") declare createdAt: Date;

  /**
   * Set only on a client read from a metadata document: until then the stored
   * copy is fresh and an authorization reads no document. A registered client
   * never has it.
   */
  @Field("date") declare metadataExpiresAt?: Date;

  /** Last authorization or refresh through the client: the sweep deletes clients idle long past any connection. */
  @Index()
  @Field("date")
  declare lastUsedAt: Date;
}
