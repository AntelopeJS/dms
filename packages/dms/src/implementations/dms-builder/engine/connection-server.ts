const USER_PARAMETER = "user";

/** A part of a URL as the driver reads it, or as written when it is not percent-encoded. */
export function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** The user a URL logs in as: the last `user` parameter, which the driver reads first, or its user part. */
export function userOf(url: URL): string {
  return (
    url.searchParams.getAll(USER_PARAMETER).at(-1) || decoded(url.username)
  );
}

/**
 * The parameters, in lower case, a driver reads the server, the socket or the proxy to connect to
 * from, and `domain`, the Windows domain of a SQL Server account.
 */
const TARGET_PARAMETERS: ReadonlySet<string> = new Set([
  "host",
  "port",
  "socketpath",
  "proxyhost",
  "proxyport",
  "servername",
  "srvservicename",
  "srvallowedhostssuffix",
  "instancename",
  "domain",
]);

/** What a URL's parameters say about the server to connect to, every repeated one included, in name order. */
function targetOf(url: URL): string {
  const target = new URLSearchParams(
    [...url.searchParams]
      .map(([name, value]) => [name.toLowerCase(), value])
      .filter(([name]) => TARGET_PARAMETERS.has(name)),
  );
  target.sort();
  return target.toString();
}

/** Whether both URLs reach the same server as the same user, by their host, port and parameters. */
export function sameServer(saved: URL, next: URL): boolean {
  return (
    decoded(saved.hostname) === decoded(next.hostname) &&
    saved.port === next.port &&
    targetOf(saved) === targetOf(next) &&
    userOf(saved) === userOf(next)
  );
}
