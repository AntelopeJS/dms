import assert from "node:assert/strict";
import { test } from "node:test";
import type { CalendarEvent } from "@antelopejs/interface-dms/base/calendar";
import { refuseBooking as refuseRoomBooking } from "./bookings/rules";
import { refuseSalesMeeting } from "./boxed/api";
import { refuseBooking as refuseOfficeBooking } from "./embedded/api";
import { refuseLeave, wholeDays as leaveOf } from "./leave/api";
import { LEAVE_PEOPLE } from "./leave/data";
import { refuseTask } from "./planning/tasks";
import { addDays, currentWeek, zonedInstant } from "./time";

const TUESDAY = addDays(currentWeek(), 1);
const WEDNESDAY = addDays(TUESDAY, 1);
const THURSDAY = addDays(TUESDAY, 2);

const timed = (day: string, from: string, to: string) => ({
  start: zonedInstant(day, from),
  end: zonedInstant(day, to),
});
const wholeDays = (from: string, to?: string) => ({
  allDay: true,
  start: from,
  end: to,
});

type Moments = Pick<CalendarEvent, "start" | "end" | "allDay">;

const NOTHING_HELD = { events: [] };

/** Each demo that refuses two events at once, and what its events share. */
const DEMOS = [
  { name: "Room bookings", refuse: refuseRoomBooking, resourceIds: ["atrium"] },
  { name: "Resource schedule", refuse: refuseTask, resourceIds: ["stone"] },
  { name: "Containers", refuse: refuseOfficeBooking, location: "Studio" },
];

/** What each demo answers to an event at `next` when it already holds one at `held`. */
function refusals(next: Moments, held: Moments): (string | undefined)[] {
  return DEMOS.map(({ refuse, name, ...shared }) => {
    const event = { title: name, ...shared };
    return refuse(
      { ...event, ...next, id: "next" },
      { events: [{ ...event, ...held, id: "held" }] },
    )?.message;
  });
}

function assertTaken(next: Moments, held: Moments, taken: boolean): void {
  assert.deepEqual(
    refusals(next, held).map((message) => message !== undefined),
    DEMOS.map(() => taken),
    `${JSON.stringify(next)} on ${JSON.stringify(held)}`,
  );
}

/** Each demo that refuses an event ending before it starts, and what its events hold. */
const ENDING_DEMOS = [
  { refuse: refuseRoomBooking, title: "Visit", resourceIds: ["atrium"] },
  { refuse: refuseOfficeBooking, title: "Visit", location: "Studio" },
  { refuse: refuseSalesMeeting, title: "Visit" },
  {
    refuse: (event: CalendarEvent) => refuseLeave(leaveOf(event), NOTHING_HELD),
    title: LEAVE_PEOPLE[0],
  },
];

/** The field each demo refuses an event at these moments under. */
function endingRefusals(moments: Moments): (string | undefined)[] {
  return ENDING_DEMOS.map(
    ({ refuse, ...event }) =>
      refuse({ id: "next", ...event, ...moments }, NOTHING_HELD)?.field,
  );
}

/** Resolves when every case has run. */
export const settled = Promise.all([
  test("an all-day event and a timed one of the same day are refused both ways, from midnight to midnight in Brussels; fails on a check that reads a day as the instant it starts at in UTC", () => {
    const allDay = wholeDays(TUESDAY);
    for (const [from, to] of [
      ["00:00", "00:30"],
      ["10:00", "11:00"],
      ["23:30", "24:00"],
    ]) {
      assertTaken(allDay, timed(TUESDAY, from, to), true);
      assertTaken(timed(TUESDAY, from, to), allDay, true);
    }
    assertTaken(allDay, allDay, true);
    assertTaken(timed(WEDNESDAY, "00:00", "01:00"), allDay, false);
    assertTaken(allDay, timed(WEDNESDAY, "00:00", "01:00"), false);
  }),
  test("an all-day event holds its last day; fails on a check that ends it when that day starts", () => {
    const twoDays = wholeDays(TUESDAY, WEDNESDAY);
    assertTaken(timed(WEDNESDAY, "10:00", "11:00"), twoDays, true);
    assertTaken(wholeDays(WEDNESDAY), twoDays, true);
    assertTaken(timed(THURSDAY, "10:00", "11:00"), twoDays, false);
  }),
  test("a refusal on an all-day event names the day and no hour; fails on a sentence that reads the day as 01:00", () => {
    assert.deepEqual(
      refusals(timed(TUESDAY, "10:00", "11:00"), wholeDays(TUESDAY)),
      [
        "That room is already booked then.",
        "Muriel Stone already has Resource schedule on Tuesday.",
        "Studio is already booked all day (Containers).",
      ],
    );
  }),
  test("an event that ends before it starts, in hours or in days, is refused under its end; fails on a route that stores it, or rounds it to one day", () => {
    const allUnderEnd = ENDING_DEMOS.map(() => "end");
    const allAccepted = ENDING_DEMOS.map(() => undefined);
    assert.deepEqual(
      endingRefusals(timed(TUESDAY, "10:00", "09:00")),
      allUnderEnd,
    );
    assert.deepEqual(endingRefusals(wholeDays(THURSDAY, TUESDAY)), allUnderEnd);
    assert.deepEqual(
      endingRefusals(timed(TUESDAY, "09:00", "10:00")),
      allAccepted,
    );
    assert.deepEqual(endingRefusals(wholeDays(TUESDAY)), allAccepted);
  }),
]);
