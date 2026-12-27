import assert from "node:assert/strict";
import { test } from "node:test";
import { CalendarStore } from "../store";
import { seedLeave } from "./data";

/** Resolves when the case has run. */
export const settled =
  test("the leave planner shows the leave of the new year from its first day in Brussels, and keeps a change until then; fails on a store that seeds again only on the next Monday", (t) => {
    t.mock.timers.enable({
      apis: ["Date"],
      now: Date.parse("2026-12-29T09:00:00Z"),
    });
    const store = new CalendarStore(seedLeave, { idPrefix: "leave" });
    const years = () =>
      new Set(store.events.map(({ start }) => start.slice(0, 4)));
    store.remove("leave-1");
    const kept = store.events.length;

    t.mock.timers.setTime(Date.parse("2026-12-31T22:59:00Z"));
    assert.deepEqual(years(), new Set(["2026"]));
    assert.equal(store.events.length, kept);

    for (const now of ["2026-12-31T23:00:00Z", "2027-01-03T12:00:00Z"]) {
      t.mock.timers.setTime(Date.parse(now));
      assert.deepEqual(years(), new Set(["2027"]), now);
      assert.equal(store.events.length, kept + 1, now);
    }
  });
