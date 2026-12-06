import assert from "node:assert/strict";
import test from "node:test";
import { EMAIL_SHADOW_STEPS } from "../src/vocabulary.mjs";
import { dmsDefaultLightShadows } from "./helpers/dms-default-shadows.mjs";

await test("the e-mail shadow steps are the light shadow tokens of the DMS default, name for name and layer for layer; a step added, dropped or reshaped on one side fails it", () => {
  assert.deepEqual(EMAIL_SHADOW_STEPS, dmsDefaultLightShadows());
});
