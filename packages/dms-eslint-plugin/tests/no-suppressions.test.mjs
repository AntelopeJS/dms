import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import manifest from "../package.json" with { type: "json" };
import {
  checkNoSuppressions,
  findSuppressionFiles,
} from "../bin/no-suppressions.mjs";

const PACKAGE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BIN = join(PACKAGE, "bin", "dms-no-suppressions.mjs");
const root = mkdtempSync(join(tmpdir(), "dms-no-suppressions-"));
process.once("exit", () => rmSync(root, { recursive: true, force: true }));
process.env.GIT_CEILING_DIRECTORIES = root;

/**
 * @param {string} name
 * @param {string[]} files Paths under the tree, each written as an empty JSON object.
 * @returns {string} The tree's directory.
 */
function tree(name, files) {
  const directory = join(root, name);
  for (const file of files) {
    mkdirSync(dirname(join(directory, file)), { recursive: true });
    writeFileSync(join(directory, file), "{}");
  }
  mkdirSync(directory, { recursive: true });
  return directory;
}

/**
 * @param {string} name
 * @param {string[]} files Paths under the repository, each written as an empty JSON object.
 * @param {string} ignored The repository's `.gitignore`.
 * @returns {string} The repository's directory, a git work tree with nothing committed.
 */
function repository(name, files, ignored) {
  const directory = tree(name, files);
  writeFileSync(join(directory, ".gitignore"), ignored);
  const init = spawnSync("git", ["init", "-q"], { cwd: directory });
  assert.equal(init.status, 0, String(init.stderr));
  return directory;
}

/**
 * @param {string} cwd
 * @param {string[]} args
 */
function run(cwd, args) {
  return spawnSync(process.execPath, [BIN, ...args], {
    cwd,
    encoding: "utf8",
  });
}

await test("a nested eslint-suppressions.json is found and printed, one path per line, with exit code 1; a check that reads only the top folder passes it", () => {
  const directory = tree("nested", [
    "eslint-suppressions.json",
    "packages/a/frontend-vue/eslint-suppressions.json",
    "packages/a/package.json",
  ]);
  const result = run(directory, []);
  assert.equal(result.status, 1);
  assert.equal(
    result.stdout,
    `${[
      "eslint-suppressions.json",
      join("packages", "a", "frontend-vue", "eslint-suppressions.json"),
    ].join("\n")}\n`,
  );
  assert.equal(result.stderr, "");
});

await test("a folder that the build or a dependency owns is not read; a check that walks node_modules or dist fails on a vendored file", () => {
  const directory = tree("ignored", [
    "node_modules/pkg/eslint-suppressions.json",
    ".git/eslint-suppressions.json",
    "dist/eslint-suppressions.json",
    ".nuxt/eslint-suppressions.json",
    ".output/eslint-suppressions.json",
    "src/node_modules/pkg/eslint-suppressions.json",
  ]);
  assert.deepEqual(findSuppressionFiles(directory), []);
});

await test("a clean tree passes silently with exit code 0; a check that prints a summary on success fails", () => {
  const directory = tree("clean", ["package.json", "src/index.ts"]);
  const result = run(directory, []);
  assert.deepEqual(
    { status: result.status, stdout: result.stdout, stderr: result.stderr },
    { status: 0, stdout: "", stderr: "" },
  );
});

await test("in a git repository, every file of the repository is read from any folder of it, minus what git ignores; a check that reads only the folder it runs in passes the root and a sibling package", () => {
  const directory = repository(
    "repository",
    [
      "eslint-suppressions.json",
      "sidecar/eslint-suppressions.json",
      "frontend-vue/eslint-suppressions.json",
      "frontend-vue/package.json",
      "node_modules/pkg/eslint-suppressions.json",
      "dist/eslint-suppressions.json",
      "frontend-vue/.types/copy/eslint-suppressions.json",
    ],
    "node_modules\ndist\n.types\n",
  );
  const result = run(join(directory, "frontend-vue"), []);
  assert.equal(result.status, 1);
  assert.equal(
    result.stdout,
    `${[
      "eslint-suppressions.json",
      join("frontend-vue", "eslint-suppressions.json"),
      join("sidecar", "eslint-suppressions.json"),
    ].join("\n")}\n`,
  );
  assert.equal(result.stderr, "");
});

await test("a repository whose listing passes 1 MiB is read whole; a check that keeps the default output buffer of a child process exits with 2", () => {
  const long = "x".repeat(200);
  const directory = repository(
    "large",
    [
      ...Array.from({ length: 6000 }, (_, index) => `${long}${index}.ts`),
      "deep/eslint-suppressions.json",
    ],
    "",
  );
  const result = run(directory, []);
  assert.equal(result.stderr, "");
  assert.equal(result.status, 1);
  assert.equal(result.stdout, `${join("deep", "eslint-suppressions.json")}\n`);
});

await test("a folder argument exits with 2 and a message; a check that reads only the folder it is given passes the rest of the repository", () => {
  const directory = tree("arguments", ["eslint-suppressions.json"]);
  const result = run(directory, ["frontend-vue"]);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /^dms-no-suppressions: .*no argument/);
  assert.equal(result.stdout, "");
});

await test("the check is a function with the bin's exit codes; a package that exports only the bin cannot call it from prepack", () => {
  /** @type {string[]} */
  const found = [];
  const directory = tree("function", ["x/eslint-suppressions.json"]);
  assert.equal(
    checkNoSuppressions({
      cwd: directory,
      write: (line) => found.push(line),
    }),
    1,
  );
  assert.deepEqual(found, [join("x", "eslint-suppressions.json")]);
  assert.equal(checkNoSuppressions({ cwd: tree("function-clean", []) }), 0);
});

await test("the manifest ships the bins, the subpath and its types; a manifest whose files omit bin publishes commands that do not exist", () => {
  assert.ok(manifest.files.includes("bin"));
  assert.deepEqual(manifest.bin, {
    "dms-design-lint": "bin/dms-design-lint.mjs",
    "dms-no-suppressions": "bin/dms-no-suppressions.mjs",
  });
  assert.deepEqual(manifest.exports["./no-suppressions"], {
    types: "./types/no-suppressions.d.mts",
    default: "./bin/no-suppressions.mjs",
  });
  assert.equal("dependencies" in manifest, false);
  for (const path of [
    ...Object.values(manifest.bin),
    manifest.exports["./no-suppressions"].types,
    manifest.exports["./no-suppressions"].default,
  ]) {
    assert.ok(existsSync(join(PACKAGE, path)), path);
  }
  assert.equal(
    import.meta.resolve("@antelopejs/dms-eslint-plugin/no-suppressions"),
    pathToFileURL(join(PACKAGE, "bin", "no-suppressions.mjs")).href,
  );
});

await test("a hook that exports GIT_DIR still has the whole repository read from any folder; a check that lets git take the folder for the root of the hook's repository passes the rest of it", () => {
  const directory = repository(
    "hook",
    ["eslint-suppressions.json", "layer/package.json"],
    "",
  );
  process.env.GIT_DIR = join(directory, ".git");
  try {
    assert.deepEqual(findSuppressionFiles(join(directory, "layer")), [
      "eslint-suppressions.json",
    ]);
  } finally {
    delete process.env.GIT_DIR;
  }
});

await test("a file in conflict during a merge is listed once; a check that prints each version git holds of it lists it three times", () => {
  const directory = repository("conflict", ["eslint-suppressions.json"], "");
  const hash = spawnSync(
    "git",
    ["hash-object", "-w", "eslint-suppressions.json"],
    { cwd: directory, encoding: "utf8" },
  ).stdout.trim();
  const versions = [1, 2, 3].map(
    (stage) => `100644 ${hash} ${stage}\teslint-suppressions.json\n`,
  );
  const update = spawnSync("git", ["update-index", "--index-info"], {
    cwd: directory,
    input: versions.join(""),
    encoding: "utf8",
  });
  assert.equal(update.status, 0, update.stderr);
  assert.deepEqual(findSuppressionFiles(directory), [
    "eslint-suppressions.json",
  ]);
});

await test("a repository git refuses to read exits with 2; a check that takes any failure of git for a folder outside a repository passes the file at the root", () => {
  const directory = repository(
    "refused",
    ["eslint-suppressions.json", "layer/package.json"],
    "",
  );
  writeFileSync(join(directory, ".git", "config"), "[broken");
  const result = run(join(directory, "layer"), []);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /^dms-no-suppressions: git .*config/);
  assert.equal(result.stdout, "");
});
