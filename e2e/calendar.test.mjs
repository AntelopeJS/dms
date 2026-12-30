import assert from "node:assert/strict";
import test from "node:test";
import {
  dragBetween,
  isCalendarEvent,
  isEventList,
  readCalendarEvents,
  resetCalendar,
} from "./calendar.ts";

await test("isCalendarEvent and isEventList accept valid event lists and refuse malformed ones", () => {
  const booking = {
    id: "bk-1",
    title: "Room booking",
    start: "2026-05-04T09:00:00.000Z",
    end: "2026-05-04T10:00:00.000Z",
    resourceIds: ["room-a"],
    data: { guestId: "ada", extra: 1 },
  };
  assert.equal(isCalendarEvent(booking), true);
  assert.equal(isCalendarEvent({ title: "Tom", start: "2026-05-04" }), true);
  assert.equal(isCalendarEvent({ title: "Tom" }), false);
  assert.equal(
    isCalendarEvent({ title: "Tom", start: "2026-05-04", resourceIds: [1] }),
    false,
  );
  assert.equal(
    isCalendarEvent({ title: "Tom", start: "2026-05-04", data: { guestId: 7 } }),
    false,
  );

  assert.equal(isEventList({ events: [booking] }), true);
  for (const invalid of [
    null,
    undefined,
    {},
    { events: null },
    { events: [{ title: "missing start" }] },
  ]) {
    assert.equal(isEventList(invalid), false);
  }
});

await test("resetCalendar, readCalendarEvents, and dragBetween issue the expected calls", async () => {
  /** @type {{ label: string, options: { method: string, path: string } }[]} */
  const calls = [];
  const dms = {
    /**
     * @param {string} label
     * @param {{ method: string, path: string }} options
     */
    async api(label, options) {
      calls.push({ label, options });
      if (options.method === "POST") return { status: 200, body: { ok: true } };
      return {
        status: 200,
        body: {
          events: [
            {
              id: "pl-2",
              title: "Peters",
              start: "2026-05-04",
              resourceIds: ["gobbe"],
            },
          ],
        },
      };
    },
  };
  await resetCalendar(
    dms,
    "/api/playground/calendar/planning",
    "reset the schedule",
  );
  const events = await readCalendarEvents(
    dms,
    "/api/playground/calendar/planning",
    "read the schedule",
    "2026-01-01",
    "2026-12-31",
  );
  assert.equal(events.length, 1);
  assert.equal(events[0]?.id, "pl-2");
  assert.deepEqual(calls, [
    {
      label: "reset the schedule",
      options: { method: "POST", path: "/api/playground/calendar/planning/reset" },
    },
    {
      label: "read the schedule",
      options: {
        method: "GET",
        path: "/api/playground/calendar/planning/events?from=2026-01-01&to=2026-12-31",
      },
    },
  ]);

  await assert.rejects(
    resetCalendar(
      {
        async api() {
          return { status: 500, body: {} };
        },
      },
      "/api/x",
      "reset",
    ),
    /answered 500/,
  );
  await assert.rejects(
    readCalendarEvents(
      {
        async api() {
          return { status: 200, body: { error: "bad" } };
        },
      },
      "/api/x",
      "read",
      "2026-01-01",
      "2026-01-02",
    ),
    /no event list answered/,
  );

  /** @type {unknown[][]} */
  const moves = [];
  const page = {
    mouse: {
      /**
       * @param {number} x
       * @param {number} y
       * @param {{ steps?: number }} [options]
       */
      async move(x, y, options) {
        moves.push(["move", x, y, options]);
      },
      async down() {
        moves.push(["down"]);
      },
      async up() {
        moves.push(["up"]);
      },
    },
  };
  await dragBetween(page, { x: 10, y: 20 }, { x: 30, y: 40 });
  assert.deepEqual(moves, [
    ["move", 10, 20, undefined],
    ["down"],
    ["move", 30, 40, { steps: 12 }],
    ["up"],
  ]);
});
