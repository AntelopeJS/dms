import type {
  CalendarData,
  CalendarEvent,
  CalendarFieldOption,
} from "@antelopejs/interface-dms/base/calendar-types";
import { addDays, currentWeek, zonedInstant } from "../time";

interface Room {
  name: string;
  description: string;
}

/** The meeting rooms of the office. */
export const ROOMS: Room[] = [
  { name: "North room", description: "8 seats, screen" },
  { name: "South room", description: "6 seats" },
  { name: "Studio", description: "4 seats, whiteboard" },
  { name: "Board room", description: "12 seats, video call" },
  { name: "Auditorium", description: "60 seats" },
];

/** The rooms as the choices of the form's `location` field. */
export const ROOM_OPTIONS: CalendarFieldOption[] = ROOMS.map(({ name }) => ({
  value: name,
  label: name,
}));

/** A room booking: the day is an offset in days from this week's Monday. */
type BookingSeed = [
  room: string,
  categoryId: string,
  title: string,
  dayOffset: number,
  start: string,
  end: string,
  owner: string,
];

const BOOKINGS: BookingSeed[] = [
  ["North room", "product", "Sprint planning", 0, "10:00", "11:30", "Yanis B."],
  [
    "Board room",
    "management",
    "Weekly committee",
    0,
    "16:00",
    "17:00",
    "Théo D.",
  ],
  [
    "South room",
    "marketing",
    "Campaign kickoff",
    1,
    "11:00",
    "12:00",
    "Léa M.",
  ],
  ["Studio", "design", "Design critique", 2, "14:00", "15:00", "Camille R."],
  ["North room", "product", "Roadmap review", 3, "10:30", "11:30", "Yanis B."],
  ["Auditorium", "management", "All-hands", 4, "15:30", "16:15", "Théo D."],
  ["South room", "product", "Sprint retro", 4, "10:00", "11:00", "Yanis B."],
  ["Studio", "design", "Design system sync", 4, "14:00", "15:00", "Camille R."],
  ["Board room", "eng", "Architecture review", 6, "09:00", "10:30", "Yanis B."],
  ["Auditorium", "management", "Q3 kickoff", 7, "10:00", "11:30", "Théo D."],
  ["Studio", "design", "Mobile workshop", 8, "14:00", "16:00", "Camille R."],
  [
    "North room",
    "product",
    "Sprint planning",
    10,
    "09:30",
    "11:00",
    "Yanis B.",
  ],
];

function booking(
  monday: string,
  [room, categoryId, title, dayOffset, start, end, owner]: BookingSeed,
  index: number,
): CalendarEvent {
  const day = addDays(monday, dayOffset);
  return {
    id: `room-${index + 1}`,
    title,
    categoryId,
    location: room,
    start: zonedInstant(day, start),
    end: zonedInstant(day, end),
    subtitle: owner,
  };
}

/** The room bookings of this week and the next. */
export function seedBookings(): CalendarEvent[] {
  const monday = currentWeek();
  return BOOKINGS.map((seed, index) => booking(monday, seed, index));
}

/** An on-call turn: who, from the first to the last day, as offsets in days from this week's Monday. */
type OnCallSeed = [who: string, fromDay: number, toDay: number];

const ON_CALL: OnCallSeed[] = [
  ["Yanis B.", 0, 1],
  ["Camille R.", 2, 3],
  ["Théo D.", 4, 6],
  ["Léa M.", 7, 8],
  ["Yanis B.", 9, 10],
  ["Camille R.", 11, 13],
];

/**
 * The IT on-call turns of this week and the next, read-only: computed on
 * each read, from the current week.
 */
export function onCallData(): CalendarData {
  const monday = currentWeek();
  return {
    categories: [{ id: "on-call", label: "IT on call", color: "info" }],
    events: ON_CALL.map(([who, from, to], index) => ({
      id: `oncall-${index + 1}`,
      title: `On call: ${who}`,
      categoryId: "on-call",
      allDay: true,
      start: addDays(monday, from),
      end: addDays(monday, to),
    })),
  };
}
