const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
/** Schemes a redirect URI may not use: the web's own, and those a browser runs or reads locally. */
const REFUSED_SCHEMES = new Set([
  "http:",
  "https:",
  "javascript:",
  "data:",
  "file:",
  "vbscript:",
  "about:",
  "blob:",
  "ftp:",
  "ws:",
  "wss:",
]);
const PRIVATE_SCHEME = /^[a-z][a-z0-9+.-]*:$/;
const MAX_REDIRECT_URI_LENGTH = 2000;

function parsed(uri: string): URL | undefined {
  if (uri.length > MAX_REDIRECT_URI_LENGTH) return undefined;
  try {
    return new URL(uri);
  } catch {
    return undefined;
  }
}

function isLoopbackHttp(url: URL): boolean {
  return url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname);
}

/**
 * Whether a client may register `uri` as a redirect URI: an `https` URL, an
 * `http` URL on a loopback host (RFC 8252 §7.3), or a private-use scheme of a
 * native app such as `cursor://` (RFC 8252 §7.1). None carries a fragment or
 * credentials.
 */
export function isAllowedRedirectUri(uri: string): boolean {
  const url = parsed(uri);
  if (!url || url.hash !== "" || url.username !== "" || url.password !== "") {
    return false;
  }
  if (url.protocol === "https:") return url.hostname !== "";
  if (isLoopbackHttp(url)) return true;
  return (
    PRIVATE_SCHEME.test(url.protocol) && !REFUSED_SCHEMES.has(url.protocol)
  );
}

function withoutPort(url: URL): string {
  const copy = new URL(url.href);
  copy.port = "";
  return copy.href;
}

/**
 * Whether the authorization request's `presented` redirect URI is one the
 * client registered: the same string, or, for a loopback `http` URI, the same
 * but for its port, which a native app picks when it starts (RFC 8252 §7.3).
 */
export function matchesRegisteredRedirectUri(
  presented: string,
  registered: readonly string[],
): boolean {
  if (registered.includes(presented)) return true;
  const url = parsed(presented);
  if (!url || !isLoopbackHttp(url)) return false;
  const portless = withoutPort(url);
  return registered.some((candidate) => {
    const other = parsed(candidate);
    return (
      other !== undefined &&
      isLoopbackHttp(other) &&
      withoutPort(other) === portless
    );
  });
}

/**
 * Where the member is sent back to, as the consent page names it: the host of
 * a web URL, or the scheme and authority of an app's own, whose authority is
 * the app's choice and names no website.
 */
export function redirectHostOf(uri: string): string {
  const url = parsed(uri);
  if (!url) return uri;
  return url.protocol === "https:" || isLoopbackHttp(url)
    ? url.host
    : `${url.protocol}//${url.host}`;
}
