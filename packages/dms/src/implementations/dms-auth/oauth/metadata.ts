import {
  AUTHORIZE_PATH,
  mcpResource,
  oauthEndpoint,
  oauthIssuer,
  REGISTER_PATH,
  REVOKE_PATH,
  TOKEN_PATH,
} from "./endpoints";
import { PKCE_METHOD } from "./pkce";
import { OAUTH_SCOPES, READ_SCOPE } from "./scope";

/**
 * The protected resource metadata of `/dms/mcp` (RFC 9728 §2). It lists
 * only `read`: MCP clients ask for every scope it lists when no challenge
 * names one, so a plain sign-in asks for read. The member still picks write
 * on the consent page, and the authorization server metadata lists both.
 */
export function protectedResourceMetadata() {
  return {
    resource: mcpResource(),
    authorization_servers: [oauthIssuer()],
    scopes_supported: [READ_SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: "DMS",
  };
}

/**
 * The authorization server metadata of the DMS (RFC 8414 §2): the code flow
 * with S256 PKCE for public clients, dynamic registration and client ID
 * metadata documents, refresh and revocation, and the issuer in every
 * authorization response (RFC 9207).
 */
export function authorizationServerMetadata() {
  return {
    issuer: oauthIssuer(),
    authorization_endpoint: oauthEndpoint(AUTHORIZE_PATH),
    token_endpoint: oauthEndpoint(TOKEN_PATH),
    registration_endpoint: oauthEndpoint(REGISTER_PATH),
    revocation_endpoint: oauthEndpoint(REVOKE_PATH),
    scopes_supported: [...OAUTH_SCOPES],
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: [PKCE_METHOD],
    authorization_response_iss_parameter_supported: true,
    client_id_metadata_document_supported: true,
  };
}
