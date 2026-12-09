import assert from "node:assert/strict";
import test from "node:test";
import { budget } from "./budgets.mjs";

await test("a budget reads the number of guardrails.budgets.json", () => {
  assert.ok(Number.isFinite(budget("sketch", "editToFrameMs")));
});

await test("a missing budget throws instead of reading as undefined", () => {
  assert.throws(() => budget("sketch", "nope"), /no number at sketch\.nope/);
});

await test("a key that holds an object is no budget", () => {
  assert.throws(() => budget("sketch"), /no number at sketch/);
});
