import assert from "node:assert/strict";
import test from "node:test";
import { freePortUsers, unreservedCalls } from "./helpers/port-callers.mjs";

await test("no file of the kit names freePort, which processes.mjs no longer exports", () => {
  assert.deepEqual(freePortUsers(), []);
});

await test("every call of restartablePort passes reservedPorts(...) as its excluded ports; a caller that passes none or a literal list fails", () => {
  assert.deepEqual(unreservedCalls(), []);
});
