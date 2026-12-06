import {
  DEFAULT_API_BASE_URL,
  getApiBaseUrl,
  getConfig,
} from "../../../config";

/** Where the backend serves the MCP route, below its public origin. */
export const MCP_RESOURCE_PATH = "/dms/mcp";
export const OAUTH_ROUTE_PREFIX = "/dms/oauth";
export const PROTECTED_RESOURCE_METADATA_PATH =
  "/.well-known/oauth-protected-resource";
export const AUTHORIZATION_SERVER_METADATA_PATH =
  "/.well-known/oauth-authorization-server";
export const REGISTER_PATH = "register";
export const AUTHORIZE_PATH = "authorize";
export const TOKEN_PATH = "token";
export const REVOKE_PATH = "revoke";

const TRAILING_SLASHES = /\/+$/;

/**
 * The OAuth issuer of `/dms/mcp`: the URL agents reach the backend on,
 * `mcp.publicUrl`, else `apiBaseUrl`, without a trailing slash. Clients
 * compare it, character for character, with the issuer of the metadata they
 * fetch.
 */
export function oauthIssuer(): string {
  const publicUrl =
    getConfig().mcp?.publicUrl ?? getApiBaseUrl() ?? DEFAULT_API_BASE_URL;
  return publicUrl.replace(TRAILING_SLASHES, "");
}

/** The canonical URI of the MCP server: the `resource` its tokens are issued for (RFC 8707). */
export function mcpResource(): string {
  return `${oauthIssuer()}${MCP_RESOURCE_PATH}`;
}

/** Where the protected resource metadata of `/dms/mcp` is served (RFC 9728, path inserted). */
export function protectedResourceMetadataUrl(): string {
  return `${oauthIssuer()}${PROTECTED_RESOURCE_METADATA_PATH}${MCP_RESOURCE_PATH}`;
}

/** The absolute URL of one OAuth endpoint. */
export function oauthEndpoint(path: string): string {
  return `${oauthIssuer()}${OAUTH_ROUTE_PREFIX}/${path}`;
}

/**
 * Whether `resource` names this MCP server: the same URI, with the scheme
 * and host in any case and an optional trailing slash, as MCP asks servers to
 * accept.
 */
export function namesThisResource(resource: string): boolean {
  let presented: URL;
  let ours: URL;
  try {
    presented = new URL(resource);
    ours = new URL(mcpResource());
  } catch {
    return false;
  }
  if (presented.hash !== "" || presented.search !== "") return false;
  const pathOf = (url: URL) => url.pathname.replace(TRAILING_SLASHES, "");
  return presented.origin === ours.origin && pathOf(presented) === pathOf(ours);
}
