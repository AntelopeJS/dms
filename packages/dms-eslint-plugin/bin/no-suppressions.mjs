import { readdirSync } from "node:fs";
import { join } from "node:path";

const SUPPRESSIONS_FILE = "eslint-suppressions.json";
const SKIPPED_DIRECTORIES = new Set([
  "node_modules",
  ".git",
  "dist",
  ".nuxt",
  ".output",
]);

/**
 * @param {string} directory
 * @param {string[]} found
 * @returns {void}
 */
function walk(directory, found) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRECTORIES.has(entry.name)) {
        walk(join(directory, entry.name), found);
      }
    } else if (entry.name === SUPPRESSIONS_FILE) {
      found.push(join(directory, entry.name));
    }
  }
}

/**
 * The `eslint-suppressions.json` files under the given directories, sorted.
 * Directories named `node_modules`, `.git`, `dist`, `.nuxt` and `.output` are
 * not entered. A directory that cannot be read throws.
 *
 * @param {readonly string[]} [directories] Where to look, the working directory by default.
 * @returns {string[]} Each path, prefixed with the directory it was found under.
 */
export function findSuppressionFiles(directories = ["."]) {
  /** @type {string[]} */
  const found = [];
  for (const directory of directories) walk(directory, found);
  return found.sort();
}

/**
 * Reports each `eslint-suppressions.json` under the given directories, one
 * path per line, and nothing when there is none.
 *
 * @param {readonly string[]} [directories] Where to look, the working directory by default.
 * @param {(line: string) => void} [write] Receives each path.
 * @returns {number} `1` when a file was found, `0` when none was.
 */
export function checkNoSuppressions(
  directories = ["."],
  write = (line) => process.stdout.write(`${line}\n`),
) {
  const found = findSuppressionFiles(directories);
  for (const path of found) write(path);
  return found.length === 0 ? 0 : 1;
}
