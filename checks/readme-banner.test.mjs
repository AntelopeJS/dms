import assert from "node:assert/strict";
import { test } from "node:test";
import { bannerTexts, withBlockCount } from "./readme-banner.mjs";

await test("the README's blocks banner shows the number of blocks the docs catalog lists (catches a count typed by hand)", () => {
  const stale = [...bannerTexts()]
    .filter(([, { current, expected }]) => current !== expected)
    .map(([path]) => path);
  assert.deepEqual(
    stale,
    [],
    "these files do not show the catalog's block count: run node checks/readme-banner.mjs",
  );
});

await test("refuses a banner whose wording no longer carries the count (catches a rewrite that skips a missing phrase)", () => {
  assert.throws(
    () => withBlockCount("<svg><title>Blocks</title></svg>", "banner", 42),
    /docs\/media\/readme\/blocks\.svg shows .* 0 times, not 2/u,
  );
});
