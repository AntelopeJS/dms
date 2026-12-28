import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { availableParallelism, constants, totalmem } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { readWeights, shardOf, testFiles } from "./test-files.mjs";

const GIB = 1024 ** 3;
const MAX_SHARDS = 4;
/** What a shard holds at its peak: the module, its MongoDB and the processes its tests start. */
const SHARD_MEMORY = 3 * GIB;
const SHARD_CPUS = 2;
/** The integration specs that may talk to the DMS through its MCP bridge file. */
const BRIDGE_SPEC = /\/integration\/(?:mcp-|builder\.)[^/]*$/;
/** Stands for every bridge spec while the files are shared out. */
const BRIDGE_UNIT = "bridge";

/**
 * The lowest memory limit of a cgroup and the groups above it, each of which the
 * kernel enforces. `process.constrainedMemory()` reads the process's own group
 * alone, and an orb limits the slice that holds the groups of its commands.
 *
 * @param {string} group A cgroup v2 path, such as `/amp.slice/run.scope`
 * @param {string} [root] Where the cgroups are mounted
 * @returns {number} Bytes, or `Infinity` when no group has a limit
 */
export function cgroupLimit(group, root = "/sys/fs/cgroup") {
  const file = join(root, group, "memory.max");
  const own = existsSync(file) ? Number(readFileSync(file, "utf8")) : NaN;
  const limit = Number.isNaN(own) ? Infinity : own;
  const above = dirname(group);
  return above === group ? limit : Math.min(limit, cgroupLimit(above, root));
}

/** @returns {number} The bytes of memory this process and its children may use */
function usableMemory() {
  const cgroups = "/proc/self/cgroup";
  const group = existsSync(cgroups)
    ? /^0::(\/.*)$/m.exec(readFileSync(cgroups, "utf8"))?.[1]
    : undefined;
  return Math.min(
    totalmem(),
    process.constrainedMemory() || Infinity,
    group ? cgroupLimit(group) : Infinity,
  );
}

/**
 * How many shards a machine runs at once.
 *
 * @param {{ cpus: number, memory: number }} machine Its CPUs and the bytes of memory it may use
 * @returns {number} From 1 to `MAX_SHARDS`
 */
export function shardCount({ cpus, memory }) {
  const fitting = Math.min(cpus / SHARD_CPUS, memory / SHARD_MEMORY);
  return Math.max(1, Math.min(MAX_SHARDS, Math.floor(fitting)));
}

/**
 * The shards of a suite. A `setup.test.js` at its root holds the hook that waits
 * for the API, so every shard starts with it. Every DMS that starts writes its
 * address and token to one file of the package, `node_modules/.cache/dms/mcp.json`,
 * so the specs that may read it (`BRIDGE_SPEC`) share a shard, the only one whose
 * DMS writes it.
 *
 * @param {string} root The suite's folder
 * @param {string[]} files Its test files
 * @param {number} count How many shards to fill
 * @param {Record<string, number>} weights Seconds per file
 * @returns {{ files: string[], bridge: boolean }[]} The shards that hold a spec
 */
export function shardsOf(root, files, count, weights) {
  const setup = files.filter((file) => file === `${root}/setup.test.js`);
  const bridge = files.filter((file) => BRIDGE_SPEC.test(file));
  const specs = files.filter(
    (file) => !setup.includes(file) && !bridge.includes(file),
  );
  const units = bridge.length > 0 ? [...specs, BRIDGE_UNIT] : specs;
  const seconds = bridge.reduce((sum, file) => sum + (weights[file] ?? 1), 0);
  return Array.from({ length: count }, (_, index) =>
    shardOf(units, index + 1, count, { ...weights, [BRIDGE_UNIT]: seconds }),
  )
    .filter((shard) => shard.length > 0)
    .map((shard) => ({
      files: [
        ...setup,
        ...shard.flatMap((unit) => (unit === BRIDGE_UNIT ? bridge : [unit])),
      ],
      bridge: shard.includes(BRIDGE_UNIT),
    }));
}

/**
 * Runs `ajs module test` on the files of one shard and prints its output in one
 * piece once it ends.
 *
 * @param {string} root The suite's folder
 * @param {{ files: string[], bridge: boolean }} shard
 * @param {string} name What the output is titled with
 * @param {Set<import("node:child_process").ChildProcess>} running Holds the child while it runs
 * @returns {Promise<boolean>} Whether every test passed
 */
function runShard(root, { files, bridge }, name, running) {
  const started = performance.now();
  const child = spawn(
    process.execPath,
    [
      "node_modules/@antelopejs/core/dist/core/cli/index.js",
      "module",
      "test",
      ".",
      "--timeout",
      "30000",
      ...files.flatMap((file) => ["-f", file]),
    ],
    {
      env: {
        ...process.env,
        DMS_PREBUILT: "1",
        DMS_TEST_DIR: root,
        DMS_TEST_NO_BRIDGE: bridge ? "" : "1",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  running.add(child);
  /** @type {Buffer[]} */
  const output = [];
  const keep = (/** @type {Buffer} */ chunk) => {
    output.push(chunk);
  };
  child.stdout.on("data", keep);
  child.stderr.on("data", keep);
  return new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code, signal) => {
      running.delete(child);
      const seconds = Math.round((performance.now() - started) / 1000);
      process.stdout.write(
        `\n=== ${name}: ${files.length} files, exit ${code ?? signal}, ${seconds} s ===\n`,
      );
      process.stdout.write(Buffer.concat(output));
      resolve(code === 0);
    });
  });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [root, ...excluded] = process.argv.slice(2);
  if (!root || !existsSync(root)) {
    throw new Error(
      "usage: node scripts/test-shards.mjs <suite> [excluded...]",
    );
  }
  const count = shardCount({
    cpus: availableParallelism(),
    memory: usableMemory(),
  });
  const shards = shardsOf(
    root,
    testFiles(root, excluded),
    count,
    readWeights("scripts/test-weights.json"),
  );
  /** @type {Set<import("node:child_process").ChildProcess>} */
  const running = new Set();
  for (const signal of /** @type {const} */ (["SIGINT", "SIGTERM"])) {
    process.on(signal, () => {
      for (const child of running) child.kill(signal);
      process.exitCode = 128 + constants.signals[signal];
    });
  }
  process.stdout.write(`${root}: ${shards.length} shards at once\n`);
  const passed = await Promise.all(
    shards.map((shard, index) =>
      runShard(root, shard, `shard ${index + 1}/${shards.length}`, running),
    ),
  );
  if (passed.includes(false)) process.exitCode ??= 1;
}
