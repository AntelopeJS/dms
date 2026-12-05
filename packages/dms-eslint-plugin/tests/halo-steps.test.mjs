import assert from "node:assert/strict";
import test from "node:test";
import { HALO_STEPS } from "../src/vocabulary.mjs";
import { dmsDefaultHalos } from "./helpers/dms-default-halos.mjs";

await test("the halo steps of the plugin are the halo tokens of the DMS default, name for name and width for width; a step added, dropped or resized on one side fails it", () => {
  assert.deepEqual(
    Object.fromEntries(
      HALO_STEPS.map(({ name, width }) => [`--${name}`, width]),
    ),
    dmsDefaultHalos(),
  );
});
