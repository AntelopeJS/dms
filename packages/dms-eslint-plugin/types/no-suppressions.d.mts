/**
 * The `eslint-suppressions.json` files under the given directories, sorted.
 * Directories named `node_modules`, `.git`, `dist`, `.nuxt` and `.output` are
 * not entered. A directory that cannot be read throws.
 *
 * @param directories Where to look, the working directory by default.
 * @returns Each path, prefixed with the directory it was found under.
 */
export function findSuppressionFiles(directories?: readonly string[]): string[];

/**
 * Reports each `eslint-suppressions.json` under the given directories, one
 * path per line, and nothing when there is none.
 *
 * @param directories Where to look, the working directory by default.
 * @param write Receives each path.
 * @returns `1` when a file was found, `0` when none was.
 */
export function checkNoSuppressions(
  directories?: readonly string[],
  write?: (line: string) => void,
): number;
