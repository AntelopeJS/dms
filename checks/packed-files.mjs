import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const SUPPRESSIONS_FILE = "eslint-suppressions.json";

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
const isRecord = (value) =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * @param {unknown} value
 * @returns {value is string}
 */
const isString = (value) => typeof value === "string";

/**
 * The workspace packages that publish: each folder of `packages` whose
 * `package.json` is not private.
 *
 * @param {string} root The repository root.
 * @returns {string[]} The package folders, sorted.
 */
export const publishablePackages = (root) =>
  readdirSync(join(root, "packages"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(root, "packages", entry.name))
    .filter((directory) => {
      try {
        /** @type {unknown} */
        const manifest = JSON.parse(
          readFileSync(join(directory, "package.json"), "utf8"),
        );
        return isRecord(manifest) && manifest["private"] !== true;
      } catch {
        return false;
      }
    })
    .sort();

/**
 * The paths `npm pack` would put in the tarball of a package, as `npm pack
 * --dry-run --json --ignore-scripts` lists them. It reads `files`, the ignore
 * files and the always-included files the way the registry upload does.
 *
 * @param {string} directory
 * @returns {string[]}
 */
export const packedFiles = (directory) => {
  const run = spawnSync(
    "npm",
    ["pack", "--dry-run", "--json", "--ignore-scripts"],
    {
      cwd: directory,
      encoding: "utf8",
      maxBuffer: 1 << 28,
      shell: process.platform === "win32",
    },
  );
  if (run.status !== 0) {
    throw new Error(`npm pack failed in ${directory}: ${run.stderr.trim()}`);
  }
  /** @type {unknown} */
  const [report] = JSON.parse(run.stdout);
  const files = isRecord(report) ? report["files"] : undefined;
  if (!Array.isArray(files)) {
    throw new Error(`npm pack listed no files for ${directory}`);
  }
  return files.flatMap((file) =>
    isRecord(file) && isString(file["path"]) ? [file["path"]] : [],
  );
};

/**
 * The `eslint-suppressions.json` files that packages would publish, as
 * `<package folder>: <packed path>`.
 *
 * @param {string[]} directories The package folders to pack.
 * @param {(directory: string) => string[]} [pack] Lists the packed paths of a folder.
 * @returns {string[]}
 */
export const packedSuppressions = (directories, pack = packedFiles) =>
  directories.flatMap((directory) =>
    pack(directory)
      .filter((path) => path.split("/").at(-1) === SUPPRESSIONS_FILE)
      .map((path) => `${directory}: ${path}`),
  );
