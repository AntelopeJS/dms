import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  packedFiles,
  packedSuppressions,
  packedWorkspaceSpecs,
  publishablePackages,
} from "./packed-files.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const scratch = mkdtempSync(join(tmpdir(), "packed-files-"));
process.once("exit", () => rmSync(scratch, { recursive: true, force: true }));

/**
 * @param {string} name
 * @param {Record<string, unknown>} manifest
 * @param {string[]} files Paths written under the package, each an empty JSON object.
 * @returns {string} The package folder.
 */
function fixture(name, manifest, files) {
  const directory = join(scratch, name);
  mkdirSync(directory, { recursive: true });
  writeFileSync(
    join(directory, "package.json"),
    JSON.stringify({ name, version: "1.0.0", ...manifest }),
  );
  for (const file of files) {
    mkdirSync(dirname(join(directory, file)), { recursive: true });
    writeFileSync(join(directory, file), "{}");
  }
  return directory;
}

await test("no publishable workspace package packs an eslint-suppressions.json; a manifest without the negation that hides a layer's budget fails it", () => {
  const packages = publishablePackages(ROOT).map((directory) =>
    relative(ROOT, directory),
  );
  assert.ok(packages.includes(join("packages", "dms")));
  assert.deepEqual(packedSuppressions(publishablePackages(ROOT)), []);
});

await test("a packed suppressions file is named with its package; a check that reads `files` instead of packing passes a folder the globs still reach", () => {
  const leaking = fixture("leaking", { files: ["layer"] }, [
    "layer/eslint-suppressions.json",
    "layer/index.js",
  ]);
  assert.deepEqual(packedSuppressions([leaking]), [
    `${leaking}: layer/eslint-suppressions.json`,
  ]);
});

await test("a negation in `files` keeps the file out of the tarball; a check that flags the file on disk fails a package that excludes it", () => {
  const excluded = fixture(
    "excluded",
    { files: ["layer", "!layer/eslint-suppressions.json"] },
    ["layer/eslint-suppressions.json", "layer/index.js"],
  );
  assert.deepEqual(packedSuppressions([excluded]), []);
});

await test("a suppressions file at the package root is caught when `files` is absent; a check that scans only nested folders passes it", () => {
  const root = fixture("root-level", {}, ["eslint-suppressions.json"]);
  assert.deepEqual(packedSuppressions([root]), [
    `${root}: eslint-suppressions.json`,
  ]);
});

await test("a file that only ends in the same name is not a suppressions file; a check that matches by substring blocks it", () => {
  const similar = fixture("similar", { files: ["docs"] }, [
    "docs/not-eslint-suppressions.json",
    "docs/eslint-suppressions.json.md",
  ]);
  assert.deepEqual(packedSuppressions([similar]), []);
});

await test("a private package is not packed; a check that packs every folder reports a layer that never publishes", () => {
  const folder = join(scratch, "workspace");
  mkdirSync(join(folder, "packages"), { recursive: true });
  /** @type {[string, Record<string, unknown>][]} */
  const manifests = [
    ["public", { name: "public" }],
    ["internal", { name: "internal", private: true }],
  ];
  for (const [name, manifest] of manifests) {
    const directory = join(folder, "packages", name);
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, "package.json"), JSON.stringify(manifest));
  }
  mkdirSync(join(folder, "packages", "no-manifest"));
  assert.deepEqual(publishablePackages(folder), [
    join(folder, "packages", "public"),
  ]);
});

await test("a package npm cannot pack fails the check; a check that treats a failed pack as an empty list passes a broken manifest", () => {
  const broken = join(scratch, "broken");
  mkdirSync(broken);
  writeFileSync(join(broken, "package.json"), "{");
  assert.throws(() => packedFiles(broken), /npm pack failed/);
});

await test("no publishable workspace package packs a `workspace:` spec in any manifest; a pack that leaves the layer manifest as it is on disk fails it", () => {
  assert.deepEqual(
    publishablePackages(ROOT)
      .filter((directory) => directory.endsWith(join("packages", "dms")))
      .flatMap((directory) =>
        packedWorkspaceSpecs(directory, { ...process.env, DMS_PREBUILT: "1" }),
      ),
    [],
  );
});

await test("a nested manifest keeps its `workspace:` spec in the tarball; a check that reads only the root manifest passes it", () => {
  const nested = fixture(
    "nested-workspace",
    { files: ["layer"], dependencies: { semver: "^7.0.0" } },
    [],
  );
  mkdirSync(join(nested, "layer"));
  writeFileSync(
    join(nested, "layer", "package.json"),
    JSON.stringify({
      name: "layer",
      dependencies: { sibling: "workspace:~", semver: "^7.0.0" },
    }),
  );
  assert.deepEqual(packedWorkspaceSpecs(nested), [
    "package/layer/package.json dependencies sibling workspace:~",
  ]);
});
