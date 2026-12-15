import assert from "node:assert/strict";
import test from "node:test";
import { GetBlockType } from "../dist/base/block-types.js";

await test("a NavCardGrid card declares its badge and its badge tone (fails when the item schema lacks them, so no editor offers them)", () => {
  const grid = GetBlockType("NavCardGrid");
  assert.ok(grid, "NavCardGrid is registered");
  const { items } = grid.config;
  assert.equal(items.type, "array");
  assert.equal(items.items.type, "object");
  const { badge, badgeTone } = items.items.properties;
  assert.equal(badge?.type, "string");
  assert.equal(badge?.optional, true);
  assert.ok(badgeTone?.enum?.includes("success"));
});
