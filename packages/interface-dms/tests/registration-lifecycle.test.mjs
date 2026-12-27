import assert from "node:assert/strict";
import test from "node:test";
import { AutomationRegistrationLifecycle } from "../dist/utils/registration-lifecycle.js";

await test("a cleanup that reported errors stays pending, blocks a new registration and runs again", () => {
  const lifecycle = new AutomationRegistrationLifecycle();
  const failure = new Error("temporary failure");
  const outcomes = [[failure], []];
  const cleanup = () => outcomes.shift() ?? assert.fail("ran a third time");

  assert.equal(lifecycle.beginRegistration(), true);
  assert.deepEqual(lifecycle.cleanup(cleanup), [failure]);
  assert.equal(lifecycle.isCleanupPending, true);
  assert.equal(lifecycle.beginRegistration(), false);
  assert.deepEqual(lifecycle.cleanup(cleanup), []);
  assert.equal(lifecycle.isCleanupPending, false);
  assert.deepEqual(lifecycle.cleanup(cleanup), []);
  assert.equal(lifecycle.beginRegistration(), true);
});
