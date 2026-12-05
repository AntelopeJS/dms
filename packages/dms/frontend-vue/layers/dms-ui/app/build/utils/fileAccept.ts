/**
 * Whether `file` matches an `accept` list of the file input: extensions
 * (`.png`), MIME types (`image/png`) and MIME wildcards (`image/*`), comma
 * separated. An empty or missing list accepts every file.
 */
export function fileMatchesAccept(
  file: File,
  accept: string | undefined,
): boolean {
  const patterns = (accept ?? "")
    .split(",")
    .map((pattern) => pattern.trim().toLowerCase())
    .filter(Boolean);
  if (patterns.length === 0) return true;
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return patterns.some((pattern) => {
    if (pattern.startsWith(".")) return name.endsWith(pattern);
    if (pattern.endsWith("/*")) return type.startsWith(pattern.slice(0, -1));
    return type === pattern;
  });
}
