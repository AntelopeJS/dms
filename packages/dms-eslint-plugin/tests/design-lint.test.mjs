import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { addedLines, runDesignLint } from "../bin/design-lint.mjs";

const PACKAGE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BIN = join(PACKAGE, "bin", "dms-design-lint.mjs");
const ESLINT_BIN = join(
  dirname(fileURLToPath(import.meta.resolve("eslint/package.json"))),
  "bin",
  "eslint.js",
);
const PRESET = `import dms from ${JSON.stringify(
  pathToFileURL(join(PACKAGE, "src", "index.mjs")).href,
)};\nexport default [...dms.configs.recommended];\n`;
const OLD_CASE = 'export const OLD_CLASS = "text-[#ff0000]";\n';
const NEW_CASE = 'export const ADDED_CLASS = "text-[#00ff00]";\n';
const CLEAN = "export const clean = 1;\n";

const root = mkdtempSync(join(tmpdir(), "dms-design-lint-"));
process.once("exit", () => rmSync(root, { recursive: true, force: true }));

/**
 * @param {string} cwd
 * @param {...string} args
 * @returns {string}
 */
function git(cwd, ...args) {
  return execFileSync(
    "git",
    [
      "-c",
      "user.name=test",
      "-c",
      "user.email=test@example.com",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    { cwd, encoding: "utf8" },
  );
}

let counter = 0;

/**
 * A repository with a committed `a.js` that holds one case, and the
 * `eslint-suppressions.json` that records it.
 *
 * @param {Record<string, string>} [extra] More committed files by path.
 * @returns {string}
 */
function repository(extra = {}) {
  counter += 1;
  const directory = join(root, `repository-${counter}`);
  mkdirSync(directory, { recursive: true });
  git(directory, "init", "-q");
  const files = {
    "eslint.config.mjs": PRESET,
    "a.js": `${OLD_CASE}${CLEAN}`,
    "eslint-suppressions.json": `${JSON.stringify({ "a.js": { "dms/no-hard-colour": { count: 1 } } })}\n`,
    ...extra,
  };
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(directory, path)), { recursive: true });
    writeFileSync(join(directory, path), content);
  }
  git(directory, "add", ".");
  git(directory, "commit", "-q", "-m", "init");
  return directory;
}

/**
 * @param {string} cwd
 * @param {string[]} argv
 * @returns {Promise<{ status: number, lines: string[], errors: string[] }>}
 */
async function lint(cwd, argv) {
  /** @type {string[]} */
  const lines = [];
  /** @type {string[]} */
  const errors = [];
  const status = await runDesignLint(argv, {
    cwd,
    write: (line) => lines.push(line),
    writeError: (line) => errors.push(line),
  });
  return { status, lines, errors };
}

/**
 * @param {string} cwd
 * @returns {number} The exit code of ESLint's own CLI, which applies the suppressions file.
 */
function eslintCli(cwd) {
  return (
    spawnSync(process.execPath, [ESLINT_BIN, "a.js"], { cwd }).status ?? -1
  );
}

await test("a case swapped into a file whose suppression count is unchanged fails; the ESLint CLI passes it, and a check that compares counts does too", async () => {
  const cwd = repository();
  writeFileSync(join(cwd, "a.js"), `${CLEAN}${NEW_CASE}`);
  git(cwd, "add", "a.js");
  assert.equal(eslintCli(cwd), 0);
  const { status, lines } = await lint(cwd, ["--staged"]);
  assert.equal(status, 1);
  assert.equal(lines.length, 1);
  assert.match(
    lines[0] ?? "",
    /^a\.js:2:\d+ dms\/no-hard-colour 'text-\[#00ff00\]'/,
  );
});

await test("a case the change does not touch passes, whatever else the commit edits; a check that reports a file's whole debt blocks every commit on it", async () => {
  const cwd = repository();
  writeFileSync(join(cwd, "a.js"), `${OLD_CASE}export const clean = 2;\n`);
  git(cwd, "add", "a.js");
  assert.deepEqual(await lint(cwd, ["--staged"]), {
    status: 0,
    lines: [],
    errors: [],
  });
});

await test("a case on a line the change edits fails even when it was already there; a check that remembers old cases by count lets an edited case through", async () => {
  const cwd = repository();
  writeFileSync(
    join(cwd, "a.js"),
    `export const OLD_CLASS = "text-[#ff0000]"; // moved\n${CLEAN}`,
  );
  git(cwd, "add", "a.js");
  const { status, lines } = await lint(cwd, ["--staged"]);
  assert.equal(status, 1);
  assert.match(lines[0] ?? "", /^a\.js:1:/);
});

await test("a new file counts every line; a check that reads only the diff of tracked files passes a new file of cases", async () => {
  const cwd = repository();
  writeFileSync(join(cwd, "b.js"), `${NEW_CASE}${OLD_CASE}`);
  git(cwd, "add", "b.js");
  const { status, lines } = await lint(cwd, ["--staged"]);
  assert.equal(status, 1);
  assert.deepEqual(
    lines.map((line) => line.split(" ")[0]?.replace(/:\d+$/, "")),
    ["b.js:1", "b.js:2"],
  );
});

await test("the token rules are in the preset the hook runs; a hook that lists the rules by name misses a new one", async () => {
  const cwd = repository();
  writeFileSync(
    join(cwd, "b.js"),
    'export const ADDED_CLASS = "border rounded-full font-mono";\n',
  );
  git(cwd, "add", "b.js");
  const { status, lines } = await lint(cwd, ["--staged"]);
  assert.equal(status, 1);
  assert.deepEqual(
    lines.map((line) => line.split(" ")[1]),
    [
      "dms/no-raw-border-width",
      "dms/no-full-radius",
      "dms/no-mono-outside-code",
    ],
  );
});

await test("a staged file whose name holds a space is linted; a diff reader that keeps the tab git writes after such a name finds no file and passes", async () => {
  const cwd = repository();
  writeFileSync(join(cwd, "my file.js"), NEW_CASE);
  git(cwd, "add", "my file.js");
  const { status, lines } = await lint(cwd, ["--staged"]);
  assert.equal(status, 1);
  assert.deepEqual(
    lines.map((line) => line.split(" dms/")[0]?.replace(/:\d+$/, "")),
    ["my file.js:1"],
  );
});

await test("a staged file whose name holds a control character is linted; a reader that leaves an escape git writes in such a name asks git for a file that does not exist and exits with 2", async () => {
  const names = ["a\rb.js", "c\u0001d.js", 'e"\t\\f.js'];
  const cwd = repository();
  for (const name of names) writeFileSync(join(cwd, name), NEW_CASE);
  git(cwd, "add", ".");
  const { status, lines, errors } = await lint(cwd, ["--staged"]);
  assert.deepEqual(errors, []);
  assert.equal(status, 1);
  assert.deepEqual(
    lines.map((line) => line.split(/:\d+:\d+ /)[0]),
    names,
  );
});

await test("a symbolic link replaced by a file counts every line of the file; a check that leaves type changes out of the diff passes its cases", async () => {
  const cwd = repository({ "shared.js": CLEAN });
  symlinkSync("shared.js", join(cwd, "b.js"));
  git(cwd, "add", "b.js");
  git(cwd, "commit", "-q", "-m", "link");
  rmSync(join(cwd, "b.js"));
  writeFileSync(join(cwd, "b.js"), NEW_CASE);
  git(cwd, "add", "b.js");
  for (const argv of [["--staged"], ["--base", "HEAD"]]) {
    const { status, lines, errors } = await lint(cwd, argv);
    assert.deepEqual(errors, []);
    assert.equal(status, 1);
    assert.match(lines[0] ?? "", /^b\.js:1:/);
  }
});

await test("the staged content is linted, not the working tree; a check that reads the disk passes a case that is staged then removed from the disk", async () => {
  const cwd = repository();
  writeFileSync(join(cwd, "a.js"), `${CLEAN}${NEW_CASE}`);
  git(cwd, "add", "a.js");
  writeFileSync(join(cwd, "a.js"), `${CLEAN}`);
  assert.equal((await lint(cwd, ["--staged"])).status, 1);
});

await test("a staged file with no case passes silently; a check that prints a summary on success fails", async () => {
  const cwd = repository();
  writeFileSync(join(cwd, "c.js"), CLEAN);
  git(cwd, "add", "c.js");
  assert.deepEqual(await lint(cwd, ["--staged"]), {
    status: 0,
    lines: [],
    errors: [],
  });
  git(cwd, "reset", "-q");
  assert.deepEqual(await lint(cwd, ["--staged"]), {
    status: 0,
    lines: [],
    errors: [],
  });
});

await test("--config names the flat config, so a layer whose config lives elsewhere is linted with it; a check that always reads eslint.config.mjs finds no config", async () => {
  const cwd = repository({ "checks/design.config.mjs": PRESET });
  git(cwd, "rm", "-q", "--cached", "eslint.config.mjs");
  rmSync(join(cwd, "eslint.config.mjs"));
  writeFileSync(join(cwd, "a.js"), `${CLEAN}${NEW_CASE}`);
  git(cwd, "add", "a.js");
  const without = await lint(cwd, ["--staged"]);
  assert.equal(without.status, 2);
  const given = await lint(cwd, [
    "--staged",
    "--config",
    join("checks", "design.config.mjs"),
  ]);
  assert.equal(given.status, 1);
  assert.match(given.lines[0] ?? "", /^a\.js:2:/);
});

await test("--base compares the working tree with the ref; a check that diffs against HEAD only fails a commit that is already made", async () => {
  const cwd = repository();
  writeFileSync(join(cwd, "a.js"), `${CLEAN}${NEW_CASE}`);
  git(cwd, "commit", "-q", "-am", "swap");
  assert.equal((await lint(cwd, ["--base", "HEAD~1"])).status, 1);
  assert.equal((await lint(cwd, ["--base", "HEAD"])).status, 0);
});

await test("files named without --staged or --base count every line, so the whole debt shows; a check that applies the suppressions file hides it", async () => {
  const cwd = repository();
  const { status, lines } = await lint(cwd, ["a.js"]);
  assert.equal(status, 1);
  assert.match(lines[0] ?? "", /^a\.js:1:/);
});

await test("files named with --staged limit the run to them; a check that lints every staged file ignores the argument", async () => {
  const cwd = repository();
  writeFileSync(join(cwd, "b.js"), NEW_CASE);
  writeFileSync(join(cwd, "c.js"), NEW_CASE);
  git(cwd, "add", "b.js", "c.js");
  const { lines } = await lint(cwd, ["--staged", "b.js"]);
  assert.deepEqual(
    lines.map((line) => line.split(":")[0]),
    ["b.js"],
  );
});

await test("a file under the working directory is reported by its path from there; a check that reports the repository path breaks the editor link", async () => {
  const cwd = repository({ "layer/keep.js": CLEAN });
  const layer = join(cwd, "layer");
  writeFileSync(join(layer, "eslint.config.mjs"), PRESET);
  writeFileSync(join(layer, "new.js"), NEW_CASE);
  git(cwd, "add", "layer");
  const { lines } = await lint(layer, ["--staged"]);
  assert.match(lines[0] ?? "", /^new\.js:1:/);
});

await test("a hook that exports GIT_DIR still keeps the run to the working directory; a check that lets git read the hook's repository as rooted at the working directory lints every staged file of the repository", async () => {
  const cwd = repository({ "layer/keep.js": CLEAN });
  const layer = join(cwd, "layer");
  writeFileSync(join(layer, "eslint.config.mjs"), PRESET);
  writeFileSync(join(layer, "keep.js"), `${CLEAN}export const more = 2;\n`);
  writeFileSync(join(cwd, "root.js"), NEW_CASE);
  git(cwd, "add", ".");
  process.env.GIT_DIR = join(cwd, ".git");
  try {
    assert.deepEqual(await lint(layer, ["--staged"]), {
      status: 0,
      lines: [],
      errors: [],
    });
  } finally {
    delete process.env.GIT_DIR;
  }
});

await test("a bad invocation exits with 2 and a message, never 0 or 1; a check that lints nothing and passes a mistyped option is silent", async () => {
  const cwd = repository();
  for (const argv of [
    [],
    ["--stagd"],
    ["--base"],
    ["--staged", "--base", "HEAD"],
  ]) {
    const { status, lines, errors } = await lint(cwd, argv);
    assert.equal(status, 2, argv.join(" "));
    assert.deepEqual(lines, []);
    assert.match(errors[0] ?? "", /^dms-design-lint: /);
  }
  assert.equal((await lint(cwd, ["--base", "no-such-ref"])).status, 2);
});

await test("the bin exits with the findings' code and prints them on stdout; a bin that always exits 0 lets the hook pass", () => {
  const cwd = repository();
  writeFileSync(join(cwd, "a.js"), `${CLEAN}${NEW_CASE}`);
  git(cwd, "add", "a.js");
  const failing = spawnSync(process.execPath, [BIN, "--staged"], {
    cwd,
    encoding: "utf8",
  });
  assert.equal(failing.status, 1);
  assert.match(failing.stdout, /^a\.js:2:\d+ dms\/no-hard-colour /);
  assert.equal(failing.stderr, "");
  git(cwd, "reset", "-q");
  const passing = spawnSync(process.execPath, [BIN, "--staged"], {
    cwd,
    encoding: "utf8",
  });
  assert.deepEqual(
    { status: passing.status, stdout: passing.stdout, stderr: passing.stderr },
    { status: 0, stdout: "", stderr: "" },
  );
});

await test("a content line that begins with '++ ' is not read as a file header; a parser that matches '+++ ' anywhere moves the following lines to another file", () => {
  const diff = [
    "diff --git a/a.js b/a.js",
    "--- a/a.js",
    "+++ a.js",
    "@@ -1,0 +2,2 @@",
    "+++ looks like a header",
    "+second",
    "@@ -9 +11 @@",
    "-gone",
    "+edited",
    "diff --git a/b.js b/b.js",
    "--- /dev/null",
    "+++ b.js",
    "@@ -0,0 +1,3 @@",
    "+1",
    "+2",
    "+3",
    "diff --git a/c.js b/c.js",
    "--- a/c.js",
    "+++ /dev/null",
    "@@ -1,2 +0,0 @@",
    "-x",
    "-y",
    "",
  ].join("\n");
  assert.deepEqual(
    [...addedLines(diff)],
    [
      [
        "a.js",
        [
          [2, 3],
          [11, 11],
        ],
      ],
      ["b.js", [[1, 3]]],
    ],
  );
});

await test("a file that does not parse exits with 2 and names the place, named or staged; a run that keeps only the dms rules drops the parse error and passes a file it never read", async () => {
  const cwd = repository();
  writeFileSync(join(cwd, "broken.js"), `${CLEAN}export const = ;\n`);
  git(cwd, "add", "broken.js");
  for (const argv of [["broken.js"], ["--staged"]]) {
    const { status, lines, errors } = await lint(cwd, argv);
    assert.equal(status, 2, argv.join(" "));
    assert.deepEqual(lines, []);
    assert.match(
      errors[0] ?? "",
      /^dms-design-lint: broken\.js:2:\d+ does not parse: /,
    );
  }
});

await test("a submodule and a symbolic link are skipped and the files beside them read; a check that reads each entry of the diff as a file exits with 2", async () => {
  const cwd = repository({ "shared/util.js": CLEAN });
  const head = git(cwd, "rev-parse", "HEAD").trim();
  symlinkSync("shared", join(cwd, "folder"));
  symlinkSync(join("shared", "util.js"), join(cwd, "linked.js"));
  writeFileSync(join(cwd, "z.js"), NEW_CASE);
  mkdirSync(join(cwd, "sub"));
  git(cwd, "add", "folder", "linked.js", "z.js");
  git(cwd, "update-index", "--add", "--cacheinfo", `160000,${head},sub`);
  for (const argv of [["--staged"], ["--base", "HEAD"]]) {
    const { status, lines, errors } = await lint(cwd, argv);
    assert.deepEqual(errors, []);
    assert.equal(status, 1);
    assert.equal(lines.length, 1);
    assert.match(lines[0] ?? "", /^z\.js:1:/);
  }
});

await test("a base named like a folder is the branch; a check that leaves git to guess exits with 2", async () => {
  const cwd = repository({ "docs/readme.js": CLEAN });
  git(cwd, "branch", "docs");
  writeFileSync(join(cwd, "a.js"), `${OLD_CASE}${CLEAN}${NEW_CASE}`);
  const { status, lines, errors } = await lint(cwd, ["--base", "docs"]);
  assert.deepEqual(errors, []);
  assert.equal(status, 1);
  assert.match(lines[0] ?? "", /^a\.js:3:/);
});

await test("a git setting that joins hunks hides no file; a check that counts the lines of a hunk without its context loses the files after it", async () => {
  const lines = ["const a = 1;", "const b = 1;", "const c = 1;"];
  const cwd = repository({ "b.js": `${lines.join("\n")}\n` });
  git(cwd, "config", "diff.interHunkContext", "3");
  writeFileSync(
    join(cwd, "b.js"),
    "const a = 2;\nconst b = 1;\nconst c = 2;\n",
  );
  writeFileSync(join(cwd, "z.js"), NEW_CASE);
  git(cwd, "add", ".");
  const found = await lint(cwd, ["--staged"]);
  assert.equal(found.status, 1);
  assert.match(found.lines[0] ?? "", /^z\.js:1:/);
});
