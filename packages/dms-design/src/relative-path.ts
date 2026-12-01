import { posix } from "node:path";

const URI_SCHEME = /^[a-z][\d+.a-z-]*:/iu;

/**
 * The file that `reference`, written in the file `from`, points at, relative
 * to the design directory; undefined when the reference is absolute, a URI,
 * uses backslashes or leaves the design directory.
 */
export function resolvePath(
  from: string,
  reference: string,
): string | undefined {
  if (
    reference === "" ||
    reference.includes("\\") ||
    reference.startsWith("/") ||
    URI_SCHEME.test(reference)
  ) {
    return undefined;
  }
  const path = posix.normalize(posix.join(posix.dirname(from), reference));
  return path === "." || path === ".." || path.startsWith("../")
    ? undefined
    : path;
}
