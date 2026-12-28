import assert from "node:assert/strict";
import test from "node:test";
import { applyCalendarRecurringChange } from "../dist/base/calendar-route.js";

const ZONE = "Europe/Brussels";

await test("an occurrence that starts in the hour the clock skips keeps its length when it ends at the hour after (fails when both bounds land on one instant, which saves it zero minutes long)", () => {
  for (const [timeZone, start, end, occurrence, expected] of [
    [
      "America/New_York",
      "2026-03-02T02:00:00-05:00",
      "2026-03-02T03:00:00-05:00",
      "2026-03-08",
      ["2026-03-08T03:00:00-04:00", "2026-03-08T04:00:00-04:00"],
    ],
    [
      ZONE,
      "2026-03-02T02:30:00+01:00",
      "2026-03-02T03:15:00+01:00",
      "2026-03-29",
      ["2026-03-29T03:30:00+02:00", "2026-03-29T04:15:00+02:00"],
    ],
    [
      ZONE,
      "2026-03-02T02:15:00+01:00",
      "2026-03-02T02:45:00+01:00",
      "2026-03-29",
      ["2026-03-29T03:15:00+02:00", "2026-03-29T03:45:00+02:00"],
    ],
  ]) {
    const [, detached] = applyCalendarRecurringChange(
      {
        id: "gap",
        title: "Backup",
        start,
        end,
        recurrence: { frequency: "daily", timeZone },
      },
      { kind: "update", id: "gap", occurrence, patch: { title: "Copy" } },
      { id: "split", timeZone },
    ).events;
    assert.deepEqual([detached?.start, detached?.end], expected);
  }
});
