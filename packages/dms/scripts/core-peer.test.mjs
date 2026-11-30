import assert from "node:assert/strict";
import { test } from "node:test";
import { corePeerProblem, corePeerProblemOfDms } from "./helpers/core-peer.mjs";

/**
 * @param {string} dev
 * @param {string} peer
 */
const manifest = (dev, peer) => ({
  devDependencies: { "@antelopejs/core": dev },
  peerDependencies: { "@antelopejs/core": peer },
});

await test("the dms core peer covers the core line it is tested on", () => {
  assert.equal(corePeerProblemOfDms(), null);
});

await test("a peer pinned to the tested line is accepted", () => {
  assert.equal(corePeerProblem(manifest("~1.25.0", "~1.25.0")), null);
});

await test("a peer that misses the tested line is reported (catches a devDependency bumped past the peer)", () => {
  assert.equal(
    corePeerProblem(manifest("~1.26.0", ">=1.24.5 <1.26.0")),
    "peer >=1.24.5 <1.26.0 misses the tested @antelopejs/core ~1.26.0",
  );
});
