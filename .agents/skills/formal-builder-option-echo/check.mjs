#!/usr/bin/env node
/**
 * Runs the round-trip check of the builder options: builds `packages/dms`, then
 * runs `builder-option-echo.formal.test.ts` through the module test runner. The
 * file asserts that reading options and sending the values back changes no
 * file, and that each recorded finding still reproduces. Prints nothing when
 * the file passes. Exits 0 when it passes, 1 and `BROKEN BuilderOptionEchoIsNoop`
 * when a property or a finding changed, and 2 when the build or the runner could
 * not run.
 *
 * @packageDocumentation
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
const dms = path.join(dir, "../../../packages/dms");
const TEST_FILE = "dist/test/unit/builder/builder-option-echo.formal.test.js";
const EXIT = { ok: 0, changed: 1, tool: 2 };

if (process.argv.length > 2) {
  console.error("usage: node check.mjs");
  process.exit(EXIT.tool);
}

/**
 * Runs a command in `packages/dms` and returns its status and output.
 *
 * @param {string} command
 * @returns {{ status: number | null, output: string }}
 */
function run(command) {
  const result = spawnSync(command, {
    cwd: dms,
    shell: true,
    encoding: "utf8",
    maxBuffer: 268435456,
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

const build = run("node scripts/unless-prebuilt.mjs pnpm run compile");
if (build.status !== 0) {
  console.error(build.output);
  process.exit(EXIT.tool);
}

const test = run(`pnpm exec ajs module test . -f ${TEST_FILE}`);
if (test.status !== 0) {
  console.error(test.output);
  console.error("BROKEN BuilderOptionEchoIsNoop");
  process.exit(EXIT.changed);
}
