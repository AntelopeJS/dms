import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  packedFiles,
  packedWorkspaceSpecs,
  packageMirror,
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

await test("a package npm cannot pack fails the check; a check that treats a failed pack as an empty list passes a broken manifest", () => {
  const broken = join(scratch, "broken");
  mkdirSync(broken);
  writeFileSync(join(broken, "package.json"), "{");
  assert.throws(() => packedFiles(broken), /npm pack .* failed/);
});

await test("the packed @antelopejs/dms carries no `workspace:` spec in any manifest; a pack that leaves the layer manifest as it is on disk fails it", () => {
  const dms = packageMirror(ROOT, join(ROOT, "packages", "dms"), ["scripts"]);
  assert.deepEqual(
    packedWorkspaceSpecs(dms, { ...process.env, DMS_PREBUILT: "1" }),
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

await test("git does not ignore eslint-suppressions.json and dms-no-suppressions passes on the repository", () => {
  const ignored = spawnSync(
    "git",
    [
      "check-ignore",
      "eslint-suppressions.json",
      "packages/dms/eslint-suppressions.json",
    ],
    { cwd: ROOT, encoding: "utf8" },
  );
  assert.equal(ignored.status, 1, ignored.stdout);
  const check = spawnSync(
    process.execPath,
    [join(ROOT, "packages/dms-eslint-plugin/bin/dms-no-suppressions.mjs")],
    { cwd: ROOT, encoding: "utf8" },
  );
  assert.equal(check.status, 0, `${check.stdout}\n${check.stderr}`);
});
