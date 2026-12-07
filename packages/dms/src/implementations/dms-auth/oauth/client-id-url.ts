/** The longest primary key every supported database stores (RethinkDB's 127 characters), since the URL is the client's `_id`. */
const MAX_CLIENT_ID_LENGTH = 127;

/** What a `client_id` URL must be (CIMD §3), as the member's agent developer reads it. */
export const CLIENT_ID_URL_RULE =
  "client_id must be a normalized https URL of at most 127 characters, with a path, no fragment and no credentials";

/**
 * Whether a `client_id` names a metadata document rather than a registered
 * client: any string that parses as a URL, whatever its scheme, so a refused
 * scheme gets {@link CLIENT_ID_URL_RULE} instead of "Unknown client_id".
 */
export function isClientIdUrl(clientId: string): boolean {
  return URL.canParse(clientId);
}

/**
 * The host of a metadata-document client's `client_id` URL, with its port when
 * it is not the scheme's default, or undefined for a `client_id` that is not a
 * URL. The DMS fetched the document from this host.
 */
export function clientIdHostOf(clientId: string): string | undefined {
  return URL.parse(clientId)?.host;
}

/**
 * What a `client_id` URL gets wrong (CIMD §3), or undefined when it is an
 * `https` URL of at most 127 characters with a path, no fragment and no
 * credentials, written exactly as `URL` serializes it. The comparison is the specification's simple string
 * comparison, so the form is checked rather than normalized: an upper-case
 * host, a default port, a dot segment or an escaped one is refused.
 */
export function clientIdUrlRefusal(clientId: string): string | undefined {
  if (clientId.length > MAX_CLIENT_ID_LENGTH || clientId.includes("#")) {
    return CLIENT_ID_URL_RULE;
  }
  const url = URL.parse(clientId);
  if (
    url === null ||
    url.protocol !== "https:" ||
    url.href !== clientId ||
    url.username !== "" ||
    url.password !== "" ||
    url.pathname === "/"
  ) {
    return CLIENT_ID_URL_RULE;
  }
  return undefined;
}
