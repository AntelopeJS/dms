import assert from "node:assert/strict";
import test from "node:test";
import { IsHTTPResult } from "@antelopejs/interface-api";
import {
  applyCalendarPatch,
  applyCalendarRecurringChange,
  isCalendarConflict,
  readCalendarQuery,
  readCalendarSaveRequest,
} from "../dist/base/calendar-route.js";

const BAD_REQUEST = 400;
const ZONE = "Europe/Brussels";

/** @param {Record<string, string> | string} query */
const read = (query) => readCalendarQuery(new URLSearchParams(query));

/**
 * @param {() => unknown} attempt
 * @param {string} key
 * @param {unknown} params
 */
function assertRefused(attempt, key, params) {
  let error;
  try {
    attempt();
  } catch (thrown) {
    error = thrown;
  }
  assert.ok(IsHTTPResult(error), "The input was accepted");
  assert.equal(error.getStatus(), BAD_REQUEST);
  assert.deepEqual(JSON.parse(error.getBody()), {
    message: `$dms.refusals.calendar.${key}`,
    ...(params && { params }),
  });
}

const request = {
  changes: [],
  from: "2026-12-07",
  to: "2026-12-13",
  view: "week",
};

/** A weekday standup at 09:00 in Brussels, from Monday 2 November 2026. */
const standup = {
  id: "standup",
  title: "Standup",
  start: "2026-11-02T09:00:00+01:00",
  end: "2026-11-02T09:15:00+01:00",
  recurrence: {
    frequency: "weekly",
    weekdays: [1, 2, 3, 4, 5],
    exceptions: ["2026-11-11", "2026-12-25"],
    timeZone: ZONE,
  },
};

/** A weekly review on Mondays at 10:00 in Brussels, ten in all, from 5 October 2026. */
const review = {
  id: "review",
  title: "Review",
  start: "2026-10-05T10:00:00+02:00",
  end: "2026-10-05T11:00:00+02:00",
  recurrence: { frequency: "weekly", count: 10, timeZone: ZONE },
};

const options = { id: "split", timeZone: ZONE };

await test("reads every part of the query a calendar sends (fails a reader that drops the zone, the view, a quick filter or the search)", () => {
  const query = read(
    "from=2026-12-07&to=2026-12-13&view=week&tz=America%2FNew_York&q=%20Design%20&quickFilter_room=a,b&quickFilter_kind=",
  );

  assert.deepEqual(query, {
    from: "2026-12-07",
    to: "2026-12-13",
    view: "week",
    timeZone: "America/New_York",
    search: "Design",
    quickFilters: { room: ["a", "b"] },
  });
});

await test("reads a query of the days alone as no view, no zone, no search and no quick filter (fails a reader that invents a default)", () => {
  assert.deepEqual(read({ from: "2026-12-07", to: "2026-12-07", q: "  " }), {
    from: "2026-12-07",
    to: "2026-12-07",
    quickFilters: {},
  });
});

await test("refuses a missing day, a day off the calendar and an unknown zone (fails a reader that checks the pattern alone or trusts tz)", () => {
  assertRefused(() => read({ to: "2026-12-07" }), "day_invalid", {
    name: "from",
    text: "",
  });
  assertRefused(
    () => read({ from: "2026-12-07", to: "2026-02-30" }),
    "day_invalid",
    { name: "to", text: "2026-02-30" },
  );
  assertRefused(
    () => read({ from: "2026-12-07", to: "2026-12-07", tz: "Mars/Olympus" }),
    "time_zone_invalid",
    { text: "Mars/Olympus" },
  );
});

await test("reads a save request with its changes and flags (fails a reader that drops the occurrence, the scope or overwrite)", () => {
  const body = {
    ...request,
    overwrite: true,
    conflicts: "detect",
    changes: [
      {
        kind: "create",
        tempId: "t1",
        patch: { title: "New", start: "2026-12-08" },
      },
      {
        kind: "move",
        id: "standup",
        occurrence: "2026-12-08",
        scope: "occurrence",
        revision: "3",
        patch: {
          start: "2026-12-08T10:00:00+01:00",
          location: null,
          data: { room: null },
        },
      },
    ],
  };

  assert.deepEqual(readCalendarSaveRequest(body), body);
});

await test("refuses a body that is no save request (fails a reader that accepts an update with no id, an occurrence off the calendar, an unknown kind or no range)", () => {
  const change = { kind: "update", id: "a", patch: { title: "A" } };
  for (const body of [
    undefined,
    { ...request, changes: [{ kind: "update", patch: {} }] },
    { ...request, changes: [{ ...change, occurrence: "2026-13-01" }] },
    { ...request, changes: [{ ...change, kind: "copy" }] },
    { ...request, changes: [{ ...change, scope: "following" }] },
    { changes: [change] },
  ]) {
    assertRefused(() => readCalendarSaveRequest(body), "not_a_save_request");
  }
});

await test("answers a conflict on a revision that moved under detect, unless the user chose Overwrite (fails a check that reads force as overwrite or ignores the mode)", () => {
  const change = { kind: "move", id: "a", revision: "1" };
  const stored = { revision: "2" };
  const detect = { ...request, conflicts: "detect" };

  assert.equal(isCalendarConflict(detect, change, stored), true);
  assert.equal(
    isCalendarConflict({ ...detect, force: true }, change, stored),
    true,
  );
  assert.equal(
    isCalendarConflict({ ...detect, overwrite: true }, change, stored),
    false,
  );
  assert.equal(isCalendarConflict(request, change, stored), false);
  assert.equal(isCalendarConflict(detect, change, { revision: "1" }), false);
  assert.equal(
    isCalendarConflict(detect, { kind: "move", id: "a" }, stored),
    false,
  );
});

await test("sets a patch on an event: an absent field kept, null cleared, data merged by key (fails a patch that copies null or replaces data whole)", () => {
  const event = {
    id: "a",
    title: "A",
    start: "2026-12-08",
    end: "2026-12-09",
    location: "Room 1",
    data: { room: "r1", kind: "meeting" },
  };

  assert.deepEqual(
    applyCalendarPatch(event, {
      title: "B",
      end: null,
      data: { room: null, owner: "ann" },
    }),
    {
      id: "a",
      title: "B",
      start: "2026-12-08",
      location: "Room 1",
      data: { kind: "meeting", owner: "ann" },
    },
  );
});

await test("splits one occurrence off a series at its own wall clock (fails a split that keeps the series' first date or drops the exception)", () => {
  const written = applyCalendarRecurringChange(
    standup,
    {
      kind: "move",
      id: "standup",
      occurrence: "2026-12-08",
      scope: "occurrence",
      patch: { title: "Long standup", end: "2026-12-08T09:45:00+01:00" },
    },
    options,
  );

  assert.deepEqual(written.removed, []);
  assert.deepEqual(written.events[0].recurrence.exceptions, [
    "2026-11-11",
    "2026-12-25",
    "2026-12-08",
  ]);
  assert.deepEqual(written.events[1], {
    id: "split",
    title: "Long standup",
    start: "2026-12-08T09:00:00+01:00",
    end: "2026-12-08T09:45:00+01:00",
  });
});

await test("deletes one occurrence as an exception of the series (fails a delete that removes the series or detaches an event)", () => {
  const written = applyCalendarRecurringChange(
    standup,
    { kind: "delete", id: "standup", occurrence: "2026-12-08" },
    options,
  );

  assert.deepEqual(written.removed, []);
  assert.equal(written.events.length, 1);
  assert.ok(written.events[0].recurrence.exceptions.includes("2026-12-08"));
});

await test("moves a whole series to a new time of day across a clock change (fails a move that adds the occurrence's offset to the series' first start)", () => {
  const written = applyCalendarRecurringChange(
    review,
    {
      kind: "move",
      id: "review",
      occurrence: "2026-11-02",
      scope: "series",
      patch: {
        start: "2026-11-02T14:00:00+01:00",
        end: "2026-11-02T15:00:00+01:00",
      },
    },
    options,
  );

  assert.deepEqual(written, {
    events: [
      {
        ...review,
        start: "2026-10-05T14:00:00+02:00",
        end: "2026-10-05T15:00:00+02:00",
      },
    ],
    removed: [],
  });
});

await test("moves a series by days with its weekdays, exceptions and last day (fails a move that shifts the start alone)", () => {
  const series = {
    id: "gym",
    title: "Gym",
    start: "2026-11-02",
    allDay: true,
    recurrence: {
      frequency: "weekly",
      exceptions: ["2026-11-09"],
      until: "2026-12-28",
      timeZone: ZONE,
    },
  };

  const [moved] = applyCalendarRecurringChange(
    series,
    {
      kind: "move",
      id: "gym",
      occurrence: "2026-11-16",
      scope: "series",
      patch: { start: "2026-11-18" },
    },
    options,
  ).events;

  assert.equal(moved.start, "2026-11-04");
  assert.deepEqual(moved.recurrence.exceptions, ["2026-11-11"]);
  assert.equal(moved.recurrence.until, "2026-12-30");
});

await test("keeps the days of a series before changeableFrom under the split-off id (fails a split that rewrites the past, loses the count or gives the changed days a new id)", () => {
  const written = applyCalendarRecurringChange(
    review,
    {
      kind: "move",
      id: "review",
      occurrence: "2026-11-30",
      scope: "series",
      patch: {
        start: "2026-11-30T16:00:00+01:00",
        end: "2026-11-30T17:00:00+01:00",
      },
    },
    { ...options, changeableFrom: "2026-11-25" },
  );

  assert.deepEqual(written, {
    events: [
      {
        ...review,
        start: "2026-11-30T16:00:00+01:00",
        end: "2026-11-30T17:00:00+01:00",
        recurrence: { ...review.recurrence, count: 2 },
      },
      {
        ...review,
        id: "split",
        recurrence: { ...review.recurrence, until: "2026-11-24" },
      },
    ],
    removed: [],
  });
});

await test("changes the whole series when changeableFrom is on or before its first day (fails a split that leaves an empty history)", () => {
  const written = applyCalendarRecurringChange(
    review,
    {
      kind: "update",
      id: "review",
      occurrence: "2026-10-12",
      scope: "series",
      patch: { title: "Weekly review" },
    },
    { ...options, changeableFrom: "2026-10-05" },
  );

  assert.deepEqual(written, {
    events: [{ ...review, title: "Weekly review" }],
    removed: [],
  });
});

await test("deletes a series from changeableFrom by keeping its history and removing its id (fails a delete that loses the past)", () => {
  const written = applyCalendarRecurringChange(
    standup,
    {
      kind: "delete",
      id: "standup",
      occurrence: "2026-12-08",
      scope: "series",
    },
    { ...options, changeableFrom: "2026-12-01" },
  );

  assert.deepEqual(written.removed, ["standup"]);
  assert.equal(written.events.length, 1);
  assert.equal(written.events[0].id, "split");
  assert.equal(written.events[0].recurrence.until, "2026-11-30");
  assert.deepEqual(written.events[0].recurrence.exceptions, ["2026-11-11"]);
});

await test("writes nothing when the series ended before changeableFrom (fails a helper that answers the series unchanged as written)", () => {
  assert.deepEqual(
    applyCalendarRecurringChange(
      review,
      {
        kind: "update",
        id: "review",
        occurrence: "2026-11-30",
        scope: "series",
        patch: { title: "Late" },
      },
      { ...options, changeableFrom: "2027-01-04" },
    ),
    { events: [], removed: [] },
  );
});

await test("writes a change of an event with no recurrence as one event (fails a helper that splits or excepts a plain event)", () => {
  const meeting = { id: "m", title: "Meeting", start: "2026-12-08" };

  assert.deepEqual(
    applyCalendarRecurringChange(
      meeting,
      {
        kind: "update",
        id: "m",
        occurrence: "2026-12-08",
        patch: { title: "Sync" },
      },
      options,
    ),
    { events: [{ ...meeting, title: "Sync" }], removed: [] },
  );
  assert.deepEqual(
    applyCalendarRecurringChange(
      meeting,
      { kind: "delete", id: "m", occurrence: "2026-12-08" },
      options,
    ),
    { events: [], removed: ["m"] },
  );
});

await test("an occurrence at an hour the clock skips lands after the gap, on both sides of UTC, as the calendar draws it (fails when the offset comes from one guess, which lands an hour before it in America)", () => {
  const startOn = (
    /** @type {string} */ timeZone,
    /** @type {string} */ start,
    /** @type {string} */ occurrence,
  ) =>
    applyCalendarRecurringChange(
      {
        id: "gap",
        title: "Backup",
        start,
        recurrence: { frequency: "daily", timeZone },
      },
      { kind: "update", id: "gap", occurrence, patch: { title: "Copy" } },
      { id: "split", timeZone },
    ).events[1]?.start;
  assert.equal(
    startOn("America/New_York", "2026-03-02T02:30:00-05:00", "2026-03-08"),
    "2026-03-08T03:30:00-04:00",
  );
  assert.equal(
    startOn(ZONE, "2026-03-02T02:30:00+01:00", "2026-03-29"),
    "2026-03-29T03:30:00+02:00",
  );
  assert.equal(
    startOn("Pacific/Auckland", "2026-09-02T02:30:00+12:00", "2026-09-27"),
    "2026-09-27T03:30:00+13:00",
  );
});

await test("an occurrence at an hour the clock shows twice starts at the first one, however far the zone is from UTC (fails when both offsets are read after the change, as 12 hours each side does at +13:00)", () => {
  for (const [timeZone, start, occurrence, expected] of [
    [ZONE, "2026-10-02T02:30:00+02:00", "2026-10-25", "+02:00"],
    ["America/New_York", "2026-10-02T01:30:00-04:00", "2026-11-01", "-04:00"],
    ["Pacific/Auckland", "2026-03-02T02:30:00+13:00", "2026-04-05", "+13:00"],
    ["Pacific/Chatham", "2026-03-02T02:50:00+13:45", "2026-04-05", "+13:45"],
  ]) {
    const [, detached] = applyCalendarRecurringChange(
      {
        id: "twice",
        title: "Backup",
        start,
        recurrence: { frequency: "daily", timeZone },
      },
      { kind: "update", id: "twice", occurrence, patch: { title: "Copy" } },
      { id: "split", timeZone },
    ).events;
    assert.equal(
      detached?.start,
      `${occurrence}${start.slice(10, 19)}${expected}`,
      timeZone,
    );
  }
});

await test("a night keeps its wall-clock end through a clock change, whatever the edit (fails when its length is carried in elapsed minutes)", () => {
  const night = {
    id: "n",
    title: "Night",
    start: "2026-03-02T22:00:00+01:00",
    end: "2026-03-03T06:00:00+01:00",
    recurrence: /** @type {const} */ ({ frequency: "daily", timeZone: ZONE }),
  };
  const eve = {
    ...night,
    start: "2026-03-28T22:00:00+01:00",
    end: "2026-03-29T06:00:00+02:00",
  };
  const split = { id: "split", timeZone: ZONE };
  const renamed = applyCalendarRecurringChange(
    night,
    {
      kind: "update",
      id: "n",
      occurrence: "2026-03-30",
      scope: "series",
      patch: { title: "Shift" },
    },
    { ...split, changeableFrom: "2026-03-28" },
  ).events[0];
  assert.equal(renamed?.start, eve.start);
  assert.equal(renamed?.end, eve.end);

  const detached = applyCalendarRecurringChange(
    eve,
    {
      kind: "update",
      id: "n",
      occurrence: "2026-04-10",
      patch: { title: "Shift" },
    },
    split,
  ).events[1];
  assert.equal(detached?.end, "2026-04-11T06:00:00+02:00");

  const dragged = applyCalendarRecurringChange(
    night,
    {
      kind: "move",
      id: "n",
      occurrence: "2026-03-28",
      scope: "series",
      patch: {
        start: "2026-03-28T23:00:00+01:00",
        end: "2026-03-29T07:00:00+02:00",
      },
    },
    split,
  ).events[0];
  assert.equal(dragged?.start, "2026-03-02T23:00:00+01:00");
  assert.equal(dragged?.end, "2026-03-03T07:00:00+01:00");
});

await test("a save request whose start or end is no date is refused, and days and instants are read (fails when any text passes, or an instant with no offset, which each server reads in its own zone)", () => {
  const save = (/** @type {Record<string, unknown>} */ patch) =>
    readCalendarSaveRequest({
      ...request,
      changes: [{ kind: "update", id: "m", patch }],
    });
  for (const text of [
    "soon",
    "",
    "2026-02-30",
    "2026-02-30T09:00:00Z",
    "2026-12-08T10:00:00",
    "2026-12-08 9:00 PM",
  ]) {
    assertRefused(() => save({ start: text }), "not_a_save_request", undefined);
    assertRefused(() => save({ end: text }), "not_a_save_request", undefined);
  }
  const patch = { start: "2026-12-08T09:00:00+01:00", end: null };
  assert.deepEqual(save(patch).changes[0]?.patch, patch);
  assert.equal(
    save({ start: "2026-12-08" }).changes[0]?.patch?.start,
    "2026-12-08",
  );
});
