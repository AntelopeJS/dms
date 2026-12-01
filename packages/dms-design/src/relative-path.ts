import { posix } from "node:path";

const URI_SCHEME = /^[a-z][\d+.a-z-]*:/iu;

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
