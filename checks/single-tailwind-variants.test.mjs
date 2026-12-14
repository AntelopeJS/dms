import assert from "node:assert/strict";
import { test } from "node:test";
import { lockedReleases } from "./lock-releases.mjs";

await test("the lockfile resolves one tailwind-variants release (catches a Nuxt UI and a Vue layer on two releases, which merge classes differently and make the server render and the browser disagree)", () => {
  assert.equal(lockedReleases("tailwind-variants").length, 1);
});
