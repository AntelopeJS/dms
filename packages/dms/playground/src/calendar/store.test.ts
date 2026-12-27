import assert from "node:assert/strict";
import { test } from "node:test";
import type {
  CalendarChange,
  CalendarEvent,
} from "@antelopejs/interface-dms/base/calendar";
import { eventsFor } from "./query";
import { CalendarStore } from "./store";
import { dayOf } from "./time";

const DAY = "2026-12-22";
const SINGLE: CalendarEvent = {
  id: "single",
  title: "Review",
  start: `${DAY}T10:00:00+01:00`,
  end: `${DAY}T11:00:00+01:00`,
};
const SERIES: CalendarEvent = {
  ...SINGLE,
  id: "series",
  recurrence: { frequency: "weekly", weekdays: [2] },
};

/** A store that reads the start of a new event, as the leave planner does. */
const newStore = () =>
  new CalendarStore(() => [SINGLE, SERIES], {
    idPrefix: "test",
    complete: (event) => ({ ...event, subtitle: dayOf(event.start) }),
  });

function saved(store: CalendarStore, change: CalendarChange) {
  return store.save({ changes: [change], from: DAY, to: DAY, view: "week" });
}

const shown = (store: CalendarStore) =>
  eventsFor(store.events, { from: DAY, to: DAY, quickFilters: {} });

/** Every kind of change that writes `patch`. */
function writing(patch: CalendarChange["patch"]): CalendarChange[] {
  return [
    { kind: "create", patch: { title: "New", start: SINGLE.start, ...patch } },
    { kind: "update", id: "single", patch },
    { kind: "move", id: "single", patch },
    { kind: "resize", id: "single", patch },
    { kind: "move", id: "series", occurrence: DAY, scope: "occurrence", patch },
    { kind: "move", id: "series", occurrence: DAY, scope: "series", patch },
  ];
}

/** Resolves when every case has run. */
export const settled = Promise.all([
  test("a start or an end that is no date is refused under its field and the events still read; fails on a store that keeps it or throws on it", () => {
    for (const field of ["start", "end"] as const) {
      for (const text of ["tomorrow", "2026-02-30", "next month"]) {
        for (const change of writing({ [field]: text })) {
          const store = newStore();
          const label = `${change.kind} ${change.scope ?? ""} ${field} ${text}`;
          const { events, errors } = saved(store, change);
          assert.deepEqual(events, [], label);
          assert.deepEqual(
            errors?.map((error) => [error.index, error.code, error.field]),
            [[0, "refused", field]],
            label,
          );
          assert.deepEqual(shown(store), [SINGLE, SERIES], label);
        }
      }
    }
  }),
  test("a start and an end the calendar sends are written, and an end is cleared; fails on a check that takes instants only or refuses null", () => {
    for (const patch of [
      { start: DAY, end: DAY, allDay: true },
      { start: `${DAY}T08:00:00+01:00`, end: `${DAY}T09:00:00+01:00` },
      { start: `${DAY}T08:00:00.000Z`, end: null },
    ]) {
      const { events, errors } = saved(newStore(), writing(patch)[1]);
      assert.deepEqual(errors, []);
      assert.equal(events?.[0]?.start, patch.start);
      assert.equal(events?.[0]?.end, patch.end ?? undefined);
    }
  }),
]);
