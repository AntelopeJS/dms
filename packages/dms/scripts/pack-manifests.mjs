import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const DEPENDENCY_FIELDS = /** @type {const} */ ([
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
]);

/**
 * The manifests below the package root that `pnpm pack` ships as they are on
 * disk, relative to the package root.
 */
const NESTED_MANIFESTS = ["frontend-vue/package.json"];

const WORKSPACE = "workspace:";

/**
 * The package manager commands that run `prepack`, pack the folder and then
 * run `postpack`, which restores the manifests. A bare `pnpm run prepack`, as
 * `antelopejs-checks` runs it to build, has no `postpack` after it, so it
 * leaves the manifests alone.
 */
const PACKING_COMMANDS = new Set(["pack", "publish"]);

const Specs = z.record(z.string(), z.string()).optional();

const Manifest = z
  .object({
    name: z.string().optional(),
    version: z.string().optional(),
    dependencies: Specs,
    devDependencies: Specs,
    peerDependencies: Specs,
    optionalDependencies: Specs,
  })
  .passthrough();

/** @typedef {z.infer<typeof Manifest>} Manifest */

/**
 * The range `pnpm pack` writes for a `workspace:` spec of a package at
 * `version`: `workspace:*` is the version, `workspace:~` and `workspace:^`
 * prefix it, and any other `workspace:<range>` is that range.
 *
 * @param {string} spec
 * @param {string} version
 * @returns {string}
 */
export const workspaceRange = (spec, version) => {
  const range = spec.slice(WORKSPACE.length);
  if (range === "*") return version;
  if (range === "~" || range === "^") return `${range}${version}`;
  return range;
};

/** @typedef {Pick<Manifest, (typeof DEPENDENCY_FIELDS)[number]>} DependencyFields */

/**
 * The dependency fields of a nested manifest with each `workspace:` spec replaced by a registry range:
 * the root manifest's spec for that name when it is no longer a `workspace:`
 * one (a preview pin the release wrote), the range of the workspace package's
 * version otherwise.
 *
 * @param {Manifest} nested
 * @param {Manifest} root
 * @param {ReadonlyMap<string, string>} versions Workspace package versions by name.
 * @returns {DependencyFields}
 */
export const resolveWorkspaceSpecs = (nested, root, versions) => {
  const rootSpecs = new Map(
    DEPENDENCY_FIELDS.flatMap((field) => Object.entries(root[field] ?? {})),
  );
  /** @type {DependencyFields} */
  const resolved = {};
  for (const field of DEPENDENCY_FIELDS) {
    const specs = nested[field];
    if (specs === undefined) continue;
    resolved[field] = Object.fromEntries(
      Object.entries(specs).map(([name, spec]) => {
        if (!spec.startsWith(WORKSPACE)) return [name, spec];
        const rootSpec = rootSpecs.get(name);
        if (rootSpec !== undefined && !rootSpec.startsWith(WORKSPACE)) {
          return [name, rootSpec];
        }
        const version = versions.get(name);
        if (version === undefined) {
          throw new Error(`${name} ${spec} names no workspace package`);
        }
        return [name, workspaceRange(spec, version)];
      }),
    );
  }
  return resolved;
};

/**
 * @param {string} file
 * @returns {Manifest}
 */
const readManifest = (file) =>
  Manifest.parse(JSON.parse(fs.readFileSync(file, "utf8")));

/**
 * The versions of the packages under `packages/` of the workspace, by name.
 *
 * @param {string} packagesDirectory
 * @returns {Map<string, string>}
 */
const workspaceVersions = (packagesDirectory) =>
  new Map(
    fs
      .readdirSync(packagesDirectory, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .flatMap((entry) => {
        const file = path.join(packagesDirectory, entry.name, "package.json");
        if (!fs.existsSync(file)) return [];
        const { name, version } = readManifest(file);
        return name === undefined || version === undefined
          ? []
          : [[name, version]];
      }),
  );

if (import.meta.main) {
  const packageRoot = fileURLToPath(new URL("..", import.meta.url));
  const backups = path.join(packageRoot, "node_modules", ".pack-manifests");
  const restore = () => {
    for (const manifest of NESTED_MANIFESTS) {
      const backup = path.join(backups, manifest);
      if (!fs.existsSync(backup)) continue;
      fs.copyFileSync(backup, path.join(packageRoot, manifest));
      fs.rmSync(backup);
    }
  };
  restore();
  if (
    process.argv[2] !== "--restore" &&
    PACKING_COMMANDS.has(process.env["npm_command"] ?? "")
  ) {
    const root = readManifest(path.join(packageRoot, "package.json"));
    const versions = workspaceVersions(path.join(packageRoot, ".."));
    for (const manifest of NESTED_MANIFESTS) {
      const file = path.join(packageRoot, manifest);
      const backup = path.join(backups, manifest);
      fs.mkdirSync(path.dirname(backup), { recursive: true });
      fs.copyFileSync(file, backup);
      const text = fs.readFileSync(file, "utf8");
      const resolved = {
        ...z.record(z.string(), z.unknown()).parse(JSON.parse(text)),
        ...resolveWorkspaceSpecs(
          Manifest.parse(JSON.parse(text)),
          root,
          versions,
        ),
      };
      fs.writeFileSync(file, `${JSON.stringify(resolved, null, 2)}\n`);
    }
  }
}
