import type {
  CalendarEvent,
  CalendarProposal,
} from "@antelopejs/interface-dms/base/calendar";
import type { CalendarRefusal } from "../save";
import {
  addDays,
  dayOf,
  endsBeforeStart,
  minutesOfDay,
  overlaps,
  timeOf,
  weekdayOf,
  zonedInstant,
} from "../time";
import {
  BOOKING_GUESTS,
  BOOKING_HOSTS,
  BOOKING_ROOMS,
  BOOKINGS_DAY_END,
  BOOKINGS_DAY_START,
} from "./data";

const MINUTES_PER_HOUR = 60;
const HALF_HOUR = 30;
const PROPOSAL_DAYS = 14;
const WEEKEND = new Set([0, 6]);

function minutesOf(time: string): number {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return hours * MINUTES_PER_HOUR + minutes;
}

const OPENS = minutesOf(BOOKINGS_DAY_START);
const CLOSES = minutesOf(BOOKINGS_DAY_END);

function wallTime(minutes: number): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(Math.floor(minutes / MINUTES_PER_HOUR))}:${pad(minutes % MINUTES_PER_HOUR)}`;
}

function final(message: string, field: string): CalendarRefusal {
  return { message, field, retryable: false };
}

export function isRoomTaken(
  booking: CalendarEvent,
  events: CalendarEvent[],
): boolean {
  const rooms = new Set(booking.resourceIds);
  return events.some(
    (other) =>
      other.id !== booking.id &&
      other.resourceIds?.some((room) => rooms.has(room)) &&
      overlaps(booking, other),
  );
}

export function refuseBooking(
  booking: CalendarEvent,
  { events }: { events: CalendarEvent[] },
): CalendarRefusal | undefined {
  if (!booking.title.trim()) return final("Give the booking a title.", "title");
  if (endsBeforeStart(booking)) {
    return final("The booking ends before it starts.", "end");
  }
  const rooms = booking.resourceIds ?? [];
  if (rooms.length === 0) {
    return final("Pick a room for the booking.", "resourceIds");
  }
  const closed = BOOKING_ROOMS.find(
    ({ id, editable }) => editable === false && rooms.includes(id),
  );
  if (closed) {
    return final(
      `${closed.label} is closed: pick another room.`,
      "resourceIds",
    );
  }
  const guest = BOOKING_GUESTS.find(({ id }) => id === booking.data?.guestId);
  if (guest?.onHold) {
    return final(
      `${guest.name} is on hold: no booking until the account is settled.`,
      "guestId",
    );
  }
  if (isRoomTaken(booking, events)) {
    return final("That room is already booked then.", "resourceIds");
  }
  return undefined;
}

/**
 * The first free hour of an open room, from the next half hour on, within the
 * opening hours of the next two weeks; `undefined` when every room is taken.
 */
export function firstFreeHour(
  events: CalendarEvent[],
  now: Date,
): CalendarProposal | undefined {
  const today = dayOf(now.toISOString());
  const earliest =
    Math.ceil(minutesOfDay(now.toISOString()) / HALF_HOUR) * HALF_HOUR;
  for (let offset = 0; offset < PROPOSAL_DAYS; offset += 1) {
    const day = addDays(today, offset);
    if (WEEKEND.has(weekdayOf(day))) continue;
    const first = Math.max(OPENS, offset === 0 ? earliest : 0);
    for (
      let from = first;
      from + MINUTES_PER_HOUR <= CLOSES;
      from += HALF_HOUR
    ) {
      const start = zonedInstant(day, wallTime(from));
      const end = zonedInstant(day, wallTime(from + MINUTES_PER_HOUR));
      const room = BOOKING_ROOMS.find(
        (candidate) =>
          candidate.editable !== false &&
          !isRoomTaken(
            { id: "", title: "", start, end, resourceIds: [candidate.id] },
            events,
          ),
      );
      if (!room) continue;
      return {
        start,
        end,
        title: "Room booking",
        categoryId: BOOKING_HOSTS[0]?.id,
        resourceIds: [room.id],
        data: { notes: "Booked from the first free hour." },
        message: `${room.label} is free from ${timeOf(start)}.`,
      };
    }
  }
  return undefined;
}
