import type {
  CalendarCategory,
  CalendarEvent,
  CalendarResource,
} from "@antelopejs/interface-dms/base/calendar";
import { addDays, currentWeek, zonedInstant } from "../time";

/** The hosts, one category each. */
export const BOOKING_HOSTS: CalendarCategory[] = [
  { id: "alice", label: "Alice Martin", color: "oklch(0.62 0.15 258)" },
  { id: "ben", label: "Ben Okafor", color: "oklch(0.65 0.13 165)" },
  { id: "chloe", label: "Chloe Dubois", color: "oklch(0.64 0.16 330)" },
];

/** The hours the calendar draws, and a proposed slot stays within. The save takes any hour. */
export const BOOKINGS_DAY_START = "08:00";
export const BOOKINGS_DAY_END = "18:00";

/** A room, named in plain text. */
type BookingRoom = CalendarResource & { label: string };

/** The rooms: Dune is closed, so no one books it. */
export const BOOKING_ROOMS: BookingRoom[] = [
  { id: "atrium", label: "Atrium" },
  { id: "birch", label: "Birch" },
  { id: "cedar", label: "Cedar" },
  {
    id: "dune",
    label: "Dune",
    description: "Closed for renovation",
    editable: false,
  },
];

/** A guest a booking is made for. A guest on hold cannot be booked. */
export interface BookingGuest {
  id: string;
  name: string;
  onHold?: boolean;
}

export const BOOKING_GUESTS: BookingGuest[] = [
  { id: "ada", name: "Ada Lovelace" },
  { id: "alan", name: "Alan Turing" },
  { id: "grace", name: "Grace Hopper", onHold: true },
  { id: "katherine", name: "Katherine Johnson" },
  { id: "margaret", name: "Margaret Hamilton" },
];

/** What a booking is until its guest checks in, and after. */
export const BOOKED = "booked";
export const CHECKED_IN = "checked-in";

type SeedBooking = [
  title: string,
  hostId: string,
  roomId: string,
  guestId: string,
  dayOffset: number,
  start: string,
  end: string,
  isCheckedIn?: true,
];

const BOOKINGS: SeedBooking[] = [
  ["Design review", "alice", "atrium", "ada", 0, "09:00", "10:30"],
  ["Candidate interview", "ben", "birch", "alan", 0, "10:00", "11:00"],
  ["Supplier call", "chloe", "cedar", "katherine", 1, "09:00", "10:00", true],
  ["Board preparation", "alice", "atrium", "margaret", 1, "13:00", "15:00"],
  ["Workshop", "ben", "birch", "ada", 2, "08:00", "12:00"],
  ["Planning", "chloe", "atrium", "alan", 3, "10:00", "11:00"],
  ["Product demo", "alice", "cedar", "katherine", 4, "14:00", "16:00"],
];

/** An event as the check-in leaves it: the guest has arrived. */
export function checkedIn(event: CalendarEvent): CalendarEvent {
  return {
    ...event,
    data: { ...event.data, status: CHECKED_IN },
    badges: [
      { label: "Checked in", tone: "success", icon: "i-ph-check-circle" },
    ],
  };
}

function seedBooking(
  monday: string,
  [
    title,
    categoryId,
    roomId,
    guestId,
    dayOffset,
    start,
    end,
    isCheckedIn,
  ]: SeedBooking,
  index: number,
): CalendarEvent {
  const day = addDays(monday, dayOffset);
  const booking: CalendarEvent = {
    id: `bookings-${index + 1}`,
    title,
    categoryId,
    resourceIds: [roomId],
    start: zonedInstant(day, start),
    end: zonedInstant(day, end),
    data: { guestId, status: BOOKED },
  };
  return isCheckedIn ? checkedIn(booking) : booking;
}

/** The bookings of the current week. */
export function seedRoomBookings(): CalendarEvent[] {
  const monday = currentWeek();
  return BOOKINGS.map((seed, index) => seedBooking(monday, seed, index));
}
