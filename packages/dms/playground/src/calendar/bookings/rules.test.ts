import assert from "node:assert/strict";
import { test } from "node:test";
import type { CalendarEvent } from "@antelopejs/interface-dms/base/calendar";
import { addDays, currentWeek, zonedInstant } from "../time";
import { BOOKING_ROOMS, seedRoomBookings } from "./data";
import { firstFreeHour, refuseBooking } from "./rules";

const MONDAY = currentWeek();
const MONDAY_MORNING = new Date(zonedInstant(MONDAY, "07:10"));
const EDITABLE_ROOMS = BOOKING_ROOMS.filter((room) => room.editable !== false);

function takingAllRooms(
  day: string,
  from: string,
  to: string,
): CalendarEvent[] {
  return EDITABLE_ROOMS.map((room, index) => ({
    id: `held-${day}-${index}`,
    title: "Held",
    start: zonedInstant(day, from),
    end: zonedInstant(day, to),
    resourceIds: [room.id],
  }));
}

function booking(patch: Partial<CalendarEvent>): CalendarEvent {
  return {
    id: "new",
    title: "Visit",
    start: zonedInstant(MONDAY, "15:00"),
    end: zonedInstant(MONDAY, "16:00"),
    resourceIds: ["birch"],
    ...patch,
  };
}

/** Resolves when every case has run. */
export const settled = Promise.all([
  test("the first free hour starts at the next half hour of an open room; fails on a slot that starts now or at the next full hour", () => {
    const slot = firstFreeHour([], new Date(zonedInstant(MONDAY, "10:10")));
    assert.equal(slot?.start, zonedInstant(MONDAY, "10:30"));
    assert.equal(slot?.end, zonedInstant(MONDAY, "11:30"));
    assert.deepEqual(slot?.resourceIds, ["atrium"]);
  }),
  test("the first free hour waits for the opening hours; fails on a slot proposed before they open", () => {
    assert.equal(
      firstFreeHour([], MONDAY_MORNING)?.start,
      zonedInstant(MONDAY, "08:00"),
    );
  }),
  test("the first free hour skips a room taken then and the closed room; fails on a slot proposed in a room another booking holds", () => {
    const events = seedRoomBookings();
    const slot = firstFreeHour(events, new Date(zonedInstant(MONDAY, "09:20")));
    assert.equal(slot?.start, zonedInstant(MONDAY, "09:30"));
    assert.deepEqual(slot?.resourceIds, ["cedar"]);
    assert.ok(!slot?.resourceIds?.includes("dune"));
  }),
  test("the first free hour moves to the next day once the day is full; fails on a slot after closing time", () => {
    const events = takingAllRooms(MONDAY, "08:00", "18:00");
    const slot = firstFreeHour(events, MONDAY_MORNING);
    assert.equal(slot?.start, zonedInstant(addDays(MONDAY, 1), "08:00"));
  }),
  test("the first free hour skips the weekend; fails on a Saturday slot", () => {
    const friday = addDays(MONDAY, 4);
    const slot = firstFreeHour([], new Date(zonedInstant(friday, "17:40")));
    assert.equal(slot?.start, zonedInstant(addDays(MONDAY, 7), "08:00"));
  }),
  test("the first free hour is nothing when no room is free for two weeks; fails on a proposal for a day beyond them or a made-up slot", () => {
    const days = Array.from({ length: 14 }, (_, offset) =>
      addDays(MONDAY, offset),
    );
    const events = days.flatMap((day) => takingAllRooms(day, "08:00", "18:00"));
    assert.equal(firstFreeHour(events, MONDAY_MORNING), undefined);
  }),
  test("a booking without a room is refused under the room, with no Retry; fails on a refusal under no field or one that may be retried", () => {
    const refusal = refuseBooking(booking({ resourceIds: [] }), { events: [] });
    assert.equal(refusal?.field, "resourceIds");
    assert.equal(refusal?.retryable, false);
  }),
  test("a booking in the closed room is refused under the room, with no Retry; fails on a route that takes the closed room the form lists", () => {
    const refusal = refuseBooking(booking({ resourceIds: ["dune"] }), {
      events: [],
    });
    assert.equal(refusal?.field, "resourceIds");
    assert.equal(refusal?.retryable, false);
  }),
  test("a booking for a guest on hold is refused under the guest, with no Retry; fails on a hold that is not checked", () => {
    const refusal = refuseBooking(booking({ data: { guestId: "grace" } }), {
      events: [],
    });
    assert.equal(refusal?.field, "guestId");
    assert.equal(refusal?.retryable, false);
  }),
  test("a booking in a room taken then is refused, and one that starts when the other ends is not; fails on a check that refuses touching bookings or lets an overlap through", () => {
    const events = seedRoomBookings();
    const taken = booking({
      resourceIds: ["atrium"],
      start: events[0]?.start ?? "",
      end: events[0]?.end,
    });
    assert.equal(refuseBooking(taken, { events })?.field, "resourceIds");
    const beside = booking({
      resourceIds: ["atrium"],
      start: events[0]?.end ?? "",
      end: zonedInstant(MONDAY, "11:30"),
    });
    assert.equal(refuseBooking(beside, { events }), undefined);
  }),
]);
