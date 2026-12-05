/**
 * The `eslint-suppressions.json` files of the repository that holds `cwd`,
 * sorted. In a git repository, these are the files git tracks or would track:
 * what `.gitignore` excludes, such as `node_modules` and build output, is not
 * read. Outside one, the files under `cwd`, without entering a directory named
 * `node_modules`, `.git`, `dist`, `.nuxt` or `.output`. A directory that cannot
 * be read throws.
 *
 * @param cwd A folder of the repository, the working directory by default.
 * @returns Each path, relative to the repository's root, or to `cwd` outside a repository.
 */
export function findSuppressionFiles(cwd?: string): string[];

/**
 * Reports each `eslint-suppressions.json` of the repository, one path per
 * line, and nothing when there is none.
 *
 * @param options A folder of the repository, the working directory by default, and what receives each path.
 * @returns `1` when a file was found, `0` when none was.
 */
export function checkNoSuppressions(options?: {
  cwd?: string;
  write?: (line: string) => void;
}): number;
