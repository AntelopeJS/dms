import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { posix, relative, resolve, sep } from "node:path";
import { gitEnvironment } from "./git-environment.mjs";

/**
 * @typedef {{ file: string, line: number, column: number, ruleId: string, message: string }} Finding
 * @typedef {{ files: string[], staged: boolean, base: string | undefined, config: string | undefined }} Options
 * @typedef {readonly [number, number]} LineRange
 */

const HUNK = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;
/** The header line of a file whose new version is a symbolic link, whose content is a path. */
const LINK = /^(?:new file mode|index \S+) 120000$/;
const QUOTED_ESCAPES = /\\(["\\abfnrtv]|[0-3][0-7]{2})/g;
/** @type {Readonly<Record<string, string>>} */
const ESCAPED = {
  '"': '"',
  "\\": "\\",
  a: "\u0007",
  b: "\b",
  f: "\f",
  n: "\n",
  r: "\r",
  t: "\t",
  v: "\v",
};

/**
 * @param {string} cwd
 * @param {string[]} args
 * @returns {string} What `git <args>` prints, git finding the repository from `cwd`.
 */
function git(cwd, args) {
  const run = spawnSync(
    "git",
    ["-c", "core.quotePath=false", "-c", "diff.renames=true", ...args],
    { cwd, env: gitEnvironment(), encoding: "utf8", maxBuffer: 1 << 28 },
  );
  if (run.error) throw run.error;
  if (run.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${run.stderr.trim()}`);
  }
  return run.stdout;
}

/**
 * @param {string} name A file name as `git diff` prints it, quoted when it holds a control character.
 * @returns {string}
 */
function unquote(name) {
  if (!name.startsWith('"')) return name;
  return name
    .slice(1, -1)
    .replace(
      QUOTED_ESCAPES,
      (/** @type {string} */ _match, /** @type {string} */ escaped) =>
        ESCAPED[escaped] ?? String.fromCharCode(Number.parseInt(escaped, 8)),
    );
}

/**
 * The lines a `git diff -U0` adds, per file. A new file adds every line, and a symbolic link has none.
 *
 * @param {string} diff The output of `git diff -U0 --no-prefix`.
 * @returns {Map<string, LineRange[]>} Inclusive line ranges by path.
 */
export function addedLines(diff) {
  /** @type {Map<string, LineRange[]>} */
  const added = new Map();
  /** @type {LineRange[] | undefined} */
  let ranges;
  let link = false;
  let removed = 0;
  let inserted = 0;
  for (const line of diff.split("\n")) {
    if (removed > 0 || inserted > 0) {
      if (line.startsWith("-")) removed -= 1;
      else if (line.startsWith("+")) inserted -= 1;
      continue;
    }
    if (line.startsWith("diff --git ")) link = false;
    else if (LINK.test(line)) link = true;
    if (line.startsWith("+++ ")) {
      const name = unquote(line.slice(4).replace(/\t$/, ""));
      ranges = link || name === "/dev/null" ? undefined : [];
      if (ranges) added.set(name, ranges);
      continue;
    }
    const hunk = HUNK.exec(line);
    if (!hunk) continue;
    removed = Number(hunk[1] ?? 1);
    inserted = Number(hunk[3] ?? 1);
    const start = Number(hunk[2]);
    if (ranges && inserted > 0) ranges.push([start, start + inserted - 1]);
  }
  return added;
}

/**
 * @param {readonly LineRange[]} ranges
 * @param {number} first
 * @param {number} last
 * @returns {boolean} Whether a line of `first..last` is in `ranges`.
 */
function touches(ranges, first, last) {
  return ranges.some(([start, end]) => first <= end && last >= start);
}

/**
 * @param {unknown} value
 * @returns {value is { ESLint: typeof import("eslint").ESLint }} Whether `value` is the ESLint module.
 */
function isEslintModule(value) {
  return (
    typeof value === "object" &&
    value !== null &&
    "ESLint" in value &&
    typeof value.ESLint === "function"
  );
}

/**
 * @param {string} cwd
 * @returns {typeof import("eslint").ESLint} The ESLint the working directory resolves, else the plugin's own.
 */
function loadEslint(cwd) {
  for (const base of [resolve(cwd, "noop.cjs"), import.meta.url]) {
    try {
      /** @type {unknown} */
      const loaded = createRequire(base)("eslint");
      if (isEslintModule(loaded)) return loaded.ESLint;
    } catch {
      continue;
    }
  }
  throw new Error("cannot load eslint: install it, it is a peer dependency");
}

/**
 * @param {string} cwd
 * @param {string} path
 * @returns {string} The path relative to `cwd`, with forward slashes.
 */
function repositoryRelative(cwd, path) {
  return relative(cwd, resolve(cwd, path)).split(sep).join(posix.sep);
}

/**
 * @param {string} cwd
 * @param {Options} options
 * @returns {{ files: string[], added: Map<string, LineRange[]> | undefined }} The files to lint and where the change adds lines; `undefined` counts every line.
 */
function plan(cwd, { files, staged, base }) {
  if (!staged && base === undefined) {
    return {
      files: files.map((file) => repositoryRelative(cwd, file)),
      added: undefined,
    };
  }
  const diffArgs = staged ? ["--cached"] : [base ?? ""];
  const diff = git(cwd, [
    "diff",
    ...diffArgs,
    "-U0",
    "--inter-hunk-context=0",
    "--ignore-submodules",
    "--no-color",
    "--no-ext-diff",
    "--no-prefix",
    "--find-renames",
    "--relative",
    "--diff-filter=ACMRT",
    "--",
  ]);
  const added = addedLines(diff);
  const listed = files.length === 0 ? [...added.keys()] : files;
  return {
    files: listed
      .map((file) => repositoryRelative(cwd, file))
      .filter((file) => added.has(file)),
    added,
  };
}

/**
 * @param {string} cwd
 * @param {string} file
 * @param {boolean} staged
 * @returns {string} The staged content of `file` when `staged`, else its content on disk.
 */
function contentOf(cwd, file, staged) {
  return staged
    ? git(cwd, ["show", `:./${file}`])
    : readFileSync(resolve(cwd, file), "utf8");
}

/**
 * @param {string} text
 * @returns {string} `text` on one line.
 */
function oneLine(text) {
  return text.replaceAll(/\s+/g, " ").trim();
}

/**
 * Lints the files through ESLint without its suppressions and keeps the
 * `dms/*` messages that sit on a line the change adds.
 *
 * @param {Options & { cwd?: string }} options
 * @returns {Promise<Finding[]>} The findings, sorted by file, line and column.
 */
export async function designLint(options) {
  const cwd = options.cwd ?? process.cwd();
  const { files, added } = plan(cwd, options);
  if (files.length === 0) return [];
  const ESLint = loadEslint(cwd);
  /** @type {import("eslint").ESLint.Options} */
  const eslintOptions = { cwd };
  if (options.config !== undefined) {
    eslintOptions.overrideConfigFile = resolve(cwd, options.config);
  }
  const eslint = new ESLint(eslintOptions);
  /** @type {Finding[]} */
  const findings = [];
  for (const file of files) {
    const ranges = added?.get(file);
    const results = await eslint.lintText(
      contentOf(cwd, file, options.staged),
      { filePath: resolve(cwd, file), warnIgnored: false },
    );
    for (const { messages } of results) {
      const broken = messages.find(({ fatal }) => fatal);
      if (broken)
        throw new Error(
          `${file}:${broken.line}:${broken.column} does not parse: ${oneLine(broken.message)}`,
        );
      for (const { ruleId, line, column, endLine, message } of messages) {
        if (!ruleId?.startsWith("dms/")) continue;
        if (ranges && !touches(ranges, line, endLine ?? line)) continue;
        findings.push({
          file,
          line,
          column,
          ruleId,
          message: oneLine(message),
        });
      }
    }
  }
  return findings.sort(
    (a, b) =>
      a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column,
  );
}

/**
 * @param {readonly string[]} argv
 * @returns {Options}
 */
function parseArguments(argv) {
  /** @type {Options} */
  const options = {
    files: [],
    staged: false,
    base: undefined,
    config: undefined,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index] ?? "";
    if (argument === "--staged") options.staged = true;
    else if (argument === "--base" || argument === "--config") {
      const value = argv[(index += 1)];
      if (value === undefined) throw new Error(`${argument} needs a value`);
      if (argument === "--base") options.base = value;
      else options.config = value;
    } else if (argument.startsWith("--")) {
      throw new Error(`unknown option ${argument}`);
    } else options.files.push(argument);
  }
  if (options.staged && options.base !== undefined) {
    throw new Error("--staged and --base exclude each other");
  }
  if (
    !options.staged &&
    options.base === undefined &&
    options.files.length === 0
  ) {
    throw new Error(
      "name files, or pass --staged or --base <ref>. usage: dms-design-lint [--staged | --base <ref>] [--config <file>] [files...]",
    );
  }
  return options;
}

/**
 * Runs the command: prints each finding as `file:line:col rule message`.
 *
 * @param {readonly string[]} argv The arguments after the command name.
 * @param {{
 *   cwd?: string,
 *   write?: (line: string) => void,
 *   writeError?: (line: string) => void,
 * }} [io]
 * @returns {Promise<number>} `0` when nothing is found, `1` when a finding is printed, `2` on a usage or run error.
 */
export async function runDesignLint(argv, io = {}) {
  const write = io.write ?? ((line) => process.stdout.write(`${line}\n`));
  const writeError =
    io.writeError ?? ((line) => process.stderr.write(`${line}\n`));
  try {
    const findings = await designLint({ ...parseArguments(argv), cwd: io.cwd });
    for (const { file, line, column, ruleId, message } of findings) {
      write(`${file}:${line}:${column} ${ruleId} ${message}`);
    }
    return findings.length === 0 ? 0 : 1;
  } catch (error) {
    writeError(
      `dms-design-lint: ${error instanceof Error ? error.message : String(error)}`,
    );
    return 2;
  }
}
