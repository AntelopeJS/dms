import assert from "node:assert/strict";
import test from "node:test";
import { e2eConfig } from "./index.mjs";
import { setEnv } from "./helpers/env.mjs";

await test("a suite runs on two workers when DMS_E2E_WORKERS is unset or empty (catches a default that changes the lanes of every suite)", async (t) => {
  for (const value of [undefined, ""]) {
    await t.test(String(value), (st) => {
      setEnv(st, { DMS_E2E_WORKERS: value, DMS_E2E_RUN: undefined });
      assert.equal(e2eConfig().workers, 2);
    });
  }
});

await test("DMS_E2E_WORKERS sets the workers of a suite (catches a hardcoded worker count a bigger runner cannot raise)", (t) => {
  setEnv(t, { DMS_E2E_WORKERS: "6", DMS_E2E_RUN: undefined });
  assert.equal(e2eConfig().workers, 6);
});

await test("DMS_E2E_RUN keeps a suite on one worker whatever DMS_E2E_WORKERS says (catches several workers driving the one run it names)", (t) => {
  setEnv(t, { DMS_E2E_WORKERS: "4", DMS_E2E_RUN: "/runs/r1" });
  assert.equal(e2eConfig().workers, 1);
});

await test("a DMS_E2E_WORKERS that is no positive integer is refused (catches a typo such as 4x or 0 silently running a default or no lanes)", async (t) => {
  for (const value of ["0", "-1", "2.5", "4x", "four"]) {
    await t.test(value, (st) => {
      setEnv(st, { DMS_E2E_WORKERS: value, DMS_E2E_RUN: undefined });
      assert.throws(
        () => e2eConfig(),
        /DMS_E2E_WORKERS expects a positive integer/,
      );
    });
  }
});
