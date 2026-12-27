import assert from "node:assert/strict";
import { test } from "node:test";
import { refuseTask, seedPlanning } from "./tasks";

/** Resolves when the case has run. */
export const settled =
  test("a task on nobody is refused under the person; fails on a route that writes a task no row of the schedule draws", () => {
    const [task] = seedPlanning();
    const refusedField = (resourceIds?: string[]) =>
      refuseTask({ ...task, resourceIds }, { events: [] })?.field;
    assert.equal(refusedField(["stone"]), undefined);
    assert.equal(refusedField([]), "resourceIds");
    assert.equal(refusedField(undefined), "resourceIds");
  });
