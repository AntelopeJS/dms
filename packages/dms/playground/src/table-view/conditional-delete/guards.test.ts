import assert from "node:assert/strict";
import { test } from "node:test";
import { IsHTTPResult } from "@antelopejs/interface-api";
import { assertDueDateAhead } from "./guards";

/** Resolves when the case has run. */
export const settled =
  test("a task due today is accepted until the day ends and one due yesterday is refused; fails on a guard that compares the day with the current time", (t) => {
    t.mock.timers.enable({
      apis: ["Date"],
      now: Date.parse("2026-12-27T23:30:00Z"),
    });
    assertDueDateAhead("2026-12-27");
    assert.throws(
      () => assertDueDateAhead("2026-12-26"),
      (error) =>
        IsHTTPResult(error) && String(error.getBody()).includes("due_date"),
    );
  });
