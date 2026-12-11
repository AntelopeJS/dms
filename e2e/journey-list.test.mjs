import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

await test("the e2e suite lists its journeys (catches two journeys that share an id, which makes registerJourneys throw so the suite loads no test)", () => {
  const listed = spawnSync("pnpm", ["exec", "playwright", "test", "-c", "e2e", "--list"], {
    cwd: ROOT,
    encoding: "utf8",
    shell: process.platform === "win32",
  });

  assert.equal(listed.status, 0, `${listed.stdout}\n${listed.stderr}`);
  assert.match(listed.stdout, /^Total: [1-9]\d* tests? in \d+ files?$/m);
});
