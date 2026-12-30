/**
 * Whether an `If-None-Match` header makes the copy a request holds of
 * `etag` current: a comma separated list of entity tags, each compared
 * weakly, or `*`.
 */
export function etagMatches(header: string | undefined, etag: string): boolean {
  return (header ?? "")
    .split(",")
    .map((value) => value.trim().replace(/^W\//, ""))
    .some((value) => value === "*" || value === etag);
}
