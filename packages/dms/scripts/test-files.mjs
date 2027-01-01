import { readdirSync, readFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { decode, isNumber, recordOf } from "../e2e/json.mjs";

/** The test files `ajs module test` collects from a folder. */
const TEST_FILE = /\.(test|spec)\.(js|ts)$/;
const SHARD = /^--shard=(\d+)\/(\d+)$/;
const WEIGHTS = /^--weights=(.+)$/;
const FIRST = /^--first=(.+)$/;
const OPTIONS = [SHARD, WEIGHTS, FIRST];
/** What each test and hook may take, as `ajs module test --timeout`. */
const TIMEOUT_MS = 30_000;
/** How long a failed run may stay up on open handles before it exits, as `ajs` waits. */
const FORCED_EXIT_GRACE_MS = 2_000;

/**
 * Every test file under `root` but those in the `excluded` folders, sorted.
 *
 * @param {string} root The folder the runner would scan
 * @param {string[]} excluded Folders under `root` to leave out
 * @returns {string[]} The file paths, with `/` separators on every OS
 */
export function testFiles(root, excluded) {
  const skipped = new Set(excluded.map((folder) => join(folder)));
  /** @type {string[]} */
  const files = [];
  /** @param {string} folder The folder to scan */
  const visit = (folder) => {
    if (skipped.has(join(folder))) return;
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (TEST_FILE.test(entry.name))
        files.push(path.split(sep).join("/"));
    }
  };
  visit(root);
  return files.sort();
}

/**
 * The files of shard `index` (1-based) of `count`, balanced by weight with
 * the longest-processing-time rule: the files go by descending weight, then
 * path, each to the least-loaded shard, the lowest index on a tie. A file with
 * no weight counts as the median of the known weights, or 1 when none is known.
 *
 * @param {string[]} files The files
 * @param {number} index The shard, from 1 to `count`
 * @param {number} count How many shards
 * @param {Record<string, number>} [weights] Seconds per file
 * @returns {string[]} The shard's files, sorted
 */
export function shardOf(files, index, count, weights = {}) {
  if (!Number.isInteger(count) || count < 1 || index < 1 || index > count) {
    throw new RangeError(`no shard ${index}/${count}`);
  }
  const known = files
    .map((file) => weights[file])
    .filter((weight) => weight !== undefined)
    .sort((left, right) => left - right);
  const middle = Math.floor(known.length / 2);
  const fallback =
    known.length === 0
      ? 1
      : known.length % 2 === 1
        ? known[middle]
        : (known[middle - 1] + known[middle]) / 2;
  const weighted = files
    .map((file) => ({ file, weight: weights[file] ?? fallback }))
    .sort(
      (left, right) =>
        right.weight - left.weight || (left.file < right.file ? -1 : 1),
    );
  const loads = Array.from({ length: count }, () => 0);
  /** @type {string[]} */
  const chosen = [];
  for (const { file, weight } of weighted) {
    const target = loads.indexOf(Math.min(...loads));
    loads[target] += weight;
    if (target === index - 1) chosen.push(file);
  }
  return chosen.sort();
}

/**
 * @param {string} path A JSON file of seconds per test file
 * @returns {Record<string, number>}
 */
export function readWeights(path) {
  /** @type {unknown} */
  const parsed = JSON.parse(readFileSync(path, "utf8"));
  return decode(recordOf(isNumber), parsed, path, "seconds per test file");
}

/**
 * The files a CI job runs: each `--first=<file>` in order, then the test files
 * under the first folder named but those under the other folders named, or
 * shard `--shard=<index>/<count>` of them weighted by `--weights=<file>`. A
 * file given first is not run again. Run as a script, it passes them to the
 * runner of `ajs module test` in its own process, because a unit shard names
 * more files than a command line holds on Windows.
 *
 * @param {string[]} args The command line after the script
 * @returns {string[]} The file paths, with `/` separators on every OS
 */
export function jobFiles(args) {
  const unknown = args.filter(
    (arg) =>
      arg.startsWith("--") && !OPTIONS.some((option) => option.test(arg)),
  );
  if (unknown.length > 0) {
    throw new Error(
      `unknown option ${unknown.join(" ")}: pass --shard=<index>/<count>, --weights=<file> and --first=<file>`,
    );
  }
  const shard = args.map((arg) => SHARD.exec(arg)).find(Boolean);
  const weightsFile = args.map((arg) => WEIGHTS.exec(arg)).find(Boolean)?.[1];
  const first = args.flatMap((arg) => FIRST.exec(arg)?.[1] ?? []);
  const [root, ...excluded] = args.filter(
    (arg) => !OPTIONS.some((option) => option.test(arg)),
  );
  const files = testFiles(root, excluded);
  const chosen = shard
    ? shardOf(
        files,
        Number(shard[1]),
        Number(shard[2]),
        weightsFile === undefined ? undefined : readWeights(weightsFile),
      )
    : files;
  return [...first, ...chosen.filter((file) => !first.includes(file))];
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const files = jobFiles(process.argv.slice(2)).map((file) => resolve(file));
  const { TestModule } = await import("@antelopejs/core");
  if ((await TestModule(".", files, TIMEOUT_MS)) > 0) {
    process.exitCode = 1;
    setTimeout(() => process.exit(1), FORCED_EXIT_GRACE_MS).unref();
  }
}
