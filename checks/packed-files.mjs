import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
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

const DEPENDENCY_FIELDS = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
];

/**
 * @param {string} command
 * @param {string[]} args
 * @param {string} cwd
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {string} The standard output.
 */
const runOrThrow = (command, args, cwd, env) => {
  const run = spawnSync(command, args, {
    cwd,
    env,
    encoding: "utf8",
    maxBuffer: 1 << 28,
    shell: process.platform === "win32",
  });
  if (run.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} failed in ${cwd}: ${run.stderr.trim()}`,
    );
  }
  return run.stdout;
};

/**
 * The `workspace:` specs left in any manifest of the tarball `pnpm pack`
 * writes for a package, as `<packed path> <field> <name> <spec>`. `pnpm pack`
 * rewrites them only in the root manifest, and a project that installs the
 * tarball fails on any other.
 *
 * @param {string} directory The package folder.
 * @param {NodeJS.ProcessEnv} [env] The environment of `pnpm pack` and its lifecycle scripts.
 * @returns {string[]}
 */
export const packedWorkspaceSpecs = (directory, env = process.env) => {
  const destination = mkdtempSync(join(tmpdir(), "packed-workspace-"));
  try {
    runOrThrow(
      "pnpm",
      ["pack", "--pack-destination", destination],
      directory,
      env,
    );
    const tarball = readdirSync(destination).find((file) =>
      file.endsWith(".tgz"),
    );
    if (tarball === undefined) {
      throw new Error(`pnpm pack wrote no tarball for ${directory}`);
    }
    return runOrThrow("tar", ["-tzf", tarball], destination)
      .split("\n")
      .filter((path) => path.split("/").at(-1) === "package.json")
      .flatMap((path) => {
        /** @type {unknown} */
        const manifest = JSON.parse(
          runOrThrow("tar", ["-xOzf", tarball, path], destination),
        );
        if (!isRecord(manifest)) return [];
        return DEPENDENCY_FIELDS.flatMap((field) => {
          const specs = manifest[field];
          if (!isRecord(specs)) return [];
          return Object.entries(specs).flatMap(([name, spec]) =>
            isString(spec) && spec.startsWith("workspace:")
              ? [`${path} ${field} ${name} ${spec}`]
              : [],
          );
        });
      });
  } finally {
    rmSync(destination, { recursive: true, force: true });
  }
};
