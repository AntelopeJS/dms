import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { readJsonFile } from "./helpers/json-file.mjs";
import { meanWeights } from "./weights.mjs";

const SCRIPT = fileURLToPath(new URL("./weights.mjs", import.meta.url));

await test("averages each test over the runs to one decimal and sorts by key, so a refresh is stable and reviewable", () => {
  assert.deepEqual(
    meanWeights([
      { "b.test.js": 10, "a.test.js": 1 },
      { "b.test.js": 11.04, "c.test.js": 2.26 },
    ]),
    { "a.test.js": 1, "b.test.js": 10.5, "c.test.js": 2.3 },
  );
  assert.deepEqual(Object.keys(meanWeights([{ z: 1, a: 1 }])), ["a", "z"]);
});

await test("the command writes the mean of the durations files it is given, and prints a usage line and writes nothing when given none (catches a command that empties the weights on a bare run)", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "dms-e2e-weights-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const first = join(folder, "first.json");
  const second = join(folder, "second.json");
  const output = join(folder, "test-weights.json");
  writeFileSync(first, JSON.stringify({ "a.spec.ts › one": 10 }));
  writeFileSync(
    second,
    JSON.stringify({ "a.spec.ts › one": 12, "a.spec.ts › two": 3 }),
  );

  const bare = spawnSync(process.execPath, [SCRIPT, output], {
    encoding: "utf8",
  });
  assert.notEqual(bare.status, 0);
  assert.match(bare.stderr, /^usage: /);
  assert.throws(() => readJsonFile(output), { code: "ENOENT" });

  const run = spawnSync(process.execPath, [SCRIPT, output, first, second], {
    encoding: "utf8",
  });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(readJsonFile(output), {
    "a.spec.ts › one": 11,
    "a.spec.ts › two": 3,
  });
});

await test("the command writes the weights when run through a symlink, as under pnpm's node_modules (catches a main-module check that compares the real path with the linked argv path)", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "dms-e2e-weights-link-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const durations = join(folder, "durations.json");
  const output = join(folder, "test-weights.json");
  const link = join(folder, "weights-link.mjs");
  writeFileSync(durations, JSON.stringify({ "a.spec.ts › one": 4 }));
  symlinkSync(SCRIPT, link);

  const run = spawnSync(process.execPath, [link, output, durations], {
    encoding: "utf8",
  });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(readJsonFile(output), { "a.spec.ts › one": 4 });
});
