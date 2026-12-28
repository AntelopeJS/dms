import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { cgroupLimit, shardCount, shardsOf } from "./test-shards.mjs";

const GIB = 1024 ** 3;

await test("a machine runs a shard per 2 CPUs and 3 GB, from one to four; a count from the CPUs alone runs an 8 GB machine out of memory", () => {
  assert.equal(shardCount({ cpus: 8, memory: 16 * GIB }), 4);
  assert.equal(shardCount({ cpus: 32, memory: 128 * GIB }), 4);
  assert.equal(shardCount({ cpus: 8, memory: 8 * GIB }), 2);
  assert.equal(shardCount({ cpus: 4, memory: 16 * GIB }), 2);
  assert.equal(shardCount({ cpus: 1, memory: 2 * GIB }), 1);
});

await test("the memory limit is the lowest of a cgroup and those above it; reading the process's own group alone misses the limit an orb sets on the slice above", () => {
  const root = mkdtempSync(join(tmpdir(), "cgroup-"));
  try {
    mkdirSync(join(root, "orb.slice/run.scope"), { recursive: true });
    const own = join(root, "orb.slice/run.scope/memory.max");
    writeFileSync(own, "max\n");
    assert.equal(cgroupLimit("/orb.slice/run.scope", root), Infinity);
    writeFileSync(join(root, "orb.slice/memory.max"), `${8 * GIB}\n`);
    assert.equal(cgroupLimit("/orb.slice/run.scope", root), 8 * GIB);
    writeFileSync(own, `${4 * GIB}\n`);
    assert.equal(cgroupLimit("/orb.slice/run.scope", root), 4 * GIB);
  } finally {
    rmSync(root, { recursive: true });
  }
});

await test("every shard starts with the suite's setup file and each spec runs in one shard; a split that shares out the setup file races the API's start in the others", () => {
  const setup = "suite/setup.test.js";
  const specs = ["suite/a.test.js", "suite/b/setup.test.js", "suite/c.test.js"];
  const shards = shardsOf("suite", [...specs, setup], 2, {
    "suite/a.test.js": 5,
  }).map(({ files }) => files);
  assert.equal(shards.length, 2);
  for (const shard of shards) assert.equal(shard[0], setup);
  assert.deepEqual(shards.flatMap((shard) => shard.slice(1)).sort(), specs);
});

await test("a suite with fewer files than shards starts no empty shard, which would run every test of the package", () => {
  assert.deepEqual(shardsOf("suite", ["suite/a.test.js"], 4, {}), [
    { files: ["suite/a.test.js"], bridge: false },
  ]);
});

await test("the specs that may read the MCP bridge file share one shard, weighed as a whole; a split that spreads them has them read the token of another shard's DMS", () => {
  const root = "dist/test/integration";
  const bridge = [`${root}/builder.journeys.test.js`, `${root}/mcp-b.test.js`];
  const others = ["a", "b", "c"].map((name) => `${root}/${name}.test.js`);
  /** @type {Record<string, number>} */
  const weights = {};
  for (const file of bridge) weights[file] = 3;
  for (const file of others) weights[file] = 2;
  assert.deepEqual(shardsOf(root, [...others, ...bridge], 2, weights), [
    { files: bridge, bridge: true },
    { files: others, bridge: false },
  ]);
});
