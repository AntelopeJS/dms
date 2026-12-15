import assert from "node:assert/strict";
import test from "node:test";
import { GetBlockType } from "../dist/base/block-types.js";

await test("Section declares the badge, trail and footer slots its component draws (fails when its registration declares none)", () => {
  const section = GetBlockType("Section");
  assert.ok(section, "Section is registered");
  assert.deepEqual(
    (section.slots ?? []).map(({ id }) => id),
    ["badge", "trail", "footer"],
  );
});
