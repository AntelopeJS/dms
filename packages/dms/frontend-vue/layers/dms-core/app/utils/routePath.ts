const QUERY_OR_HASH = /[?#]/;

/**
 * The path part of a link, dropping its query and hash. Entries of a
 * query-parameter page share one registered slug, so anything keyed on the
 * registered route — a prefetch, a layout lookup — keys on this.
 */
export function stripQueryAndHash(link: string): string {
  const [path] = link.split(QUERY_OR_HASH);
  return path ?? link;
}

/** `path` without its trailing slash; the root keeps its own. */
export function normalizeRoutePath(path: string): string {
  return path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
}

/**
 * Whether `currentPath` is the page at `to` or one below it: `/auth/login` is
 * under `/auth`, `/authors` is not. Only the root itself matches `/`.
 */
export function matchesRoutePrefix(currentPath: string, to: string): boolean {
  const target = normalizeRoutePath(to);
  const current = normalizeRoutePath(currentPath);
  if (target === "" || target === "/") return current === target;
  return current === target || current.startsWith(`${target}/`);
}

/**
 * A link to `path` narrowed by `query`, as the single string every link
 * renderer accepts: the Inertia-backed `ULink` only takes a string `to`, and
 * stringifies an object into `[object Object]`.
 */
export function buildLinkWithQuery(
  path: string,
  query: Record<string, string> | undefined,
): string {
  const search = new URLSearchParams(query ?? {}).toString();
  return search === "" ? path : `${path}?${search}`;
}

/** The query parameters a link carries, the inverse of `buildLinkWithQuery`. */
export function parseLinkQuery(link: string): Record<string, string> {
  const [withoutHash = ""] = link.split("#");
  const queryStart = withoutHash.indexOf("?");
  if (queryStart === -1) return {};
  return Object.fromEntries(
    new URLSearchParams(withoutHash.slice(queryStart + 1)),
  );
}
