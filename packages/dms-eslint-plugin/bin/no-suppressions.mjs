import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { basename, join, normalize, relative } from "node:path";
import { gitEnvironment } from "./git-environment.mjs";

const SUPPRESSIONS_FILE = "eslint-suppressions.json";
const OUTSIDE_REPOSITORY = /not a git repository \(or any/;
const SKIPPED_DIRECTORIES = new Set([
  "node_modules",
  ".git",
  "dist",
  ".nuxt",
  ".output",
]);

/**
 * @param {string} cwd
 * @param {string[]} args
 * @returns {string | undefined} What `git` prints, or `undefined` outside a repository or without git. Any other failure throws.
 */
function git(cwd, args) {
  const result = spawnSync("git", args, {
    cwd,
    env: { ...gitEnvironment(), LC_ALL: "C" },
    encoding: "utf8",
    maxBuffer: Infinity,
  });
  if (result.status === 0) return result.stdout;
  if (result.error || OUTSIDE_REPOSITORY.test(result.stderr)) return undefined;
  throw new Error(`git ${args[0]} failed: ${result.stderr.trim()}`);
}

/**
 * @param {string} root
 * @param {string} directory
 * @param {string[]} found
 * @returns {void}
 */
function walk(root, directory, found) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRECTORIES.has(entry.name)) walk(root, path, found);
    } else if (entry.name === SUPPRESSIONS_FILE) {
      found.push(relative(root, path));
    }
  }
}

/**
 * The `eslint-suppressions.json` files of the repository that holds `cwd`,
 * sorted. In a git repository, these are the files git tracks or would track:
 * what `.gitignore` excludes, such as `node_modules` and build output, is not
 * read. Outside one, the files under `cwd`, without entering a directory named
 * `node_modules`, `.git`, `dist`, `.nuxt` or `.output`. A directory that cannot
 * be read throws, and so does a repository git refuses to read.
 *
 * @param {string} [cwd] A folder of the repository, the working directory by default.
 * @returns {string[]} Each path, relative to the repository's root, or to `cwd` outside a repository.
 */
export function findSuppressionFiles(cwd = ".") {
  const top = git(cwd, ["rev-parse", "--show-toplevel"])?.trim();
  /** @type {string[]} */
  const found = [];
  if (top === undefined) walk(cwd, cwd, found);
  else {
    const files = git(top, [
      "ls-files",
      "-z",
      "--cached",
      "--others",
      "--exclude-standard",
      "--deduplicate",
    ]);
    if (files === undefined) throw new Error(`git cannot list ${top}`);
    for (const file of files.split("\0")) {
      if (basename(file) === SUPPRESSIONS_FILE && existsSync(join(top, file)))
        found.push(normalize(file));
    }
  }
  return found.sort();
}

/**
 * Reports each `eslint-suppressions.json` of the repository, one path per
 * line, and nothing when there is none.
 *
 * @param {{ cwd?: string, write?: (line: string) => void }} [options] A folder of the repository, the working directory by default, and what receives each path.
 * @returns {number} `1` when a file was found, `0` when none was.
 */
export function checkNoSuppressions({
  cwd = ".",
  write = (line) => process.stdout.write(`${line}\n`),
} = {}) {
  const found = findSuppressionFiles(cwd);
  for (const path of found) write(path);
  return found.length === 0 ? 0 : 1;
}
