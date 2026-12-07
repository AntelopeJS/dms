import type {
  AgendaAvatar,
  AgendaCalendar,
  AgendaEvent,
} from "@antelopejs/interface-dms/base/full-agenda-types";
import { own } from "../own";
import { addDays, currentWeek, DEMO_TIME_ZONE, zonedInstant } from "../time";

/** The team's calendars. */
export const TEAM_CALENDARS: AgendaCalendar[] = [
  { id: "design", label: "Design", color: "oklch(0.62 0.15 258)" },
  { id: "product", label: "Product", color: "oklch(0.68 0.13 205)" },
  { id: "eng", label: "Engineering", color: "oklch(0.65 0.13 165)" },
  { id: "marketing", label: "Marketing", color: "oklch(0.64 0.16 330)" },
  { id: "management", label: "Management", color: "oklch(0.70 0.14 55)" },
];

/** Who leads each calendar's meetings, drawn as the event's avatar. */
interface CalendarOwners {
  [calendarId: string]: AgendaAvatar;
}

const OWNERS: CalendarOwners = {
  design: { initials: "CR", color: "oklch(0.62 0.15 258)" },
  eng: { initials: "YB", color: "oklch(0.65 0.13 165)" },
  marketing: { initials: "LM", color: "oklch(0.64 0.16 330)" },
  management: { initials: "TD", color: "oklch(0.70 0.14 55)" },
};

/**
 * One meeting of the seed: its calendar, title, day (from the Monday of the
 * current week), start, end and place.
 */
type SeedMeeting = [string, string, number, string, string, string];

/**
 * Three weeks of meetings: day 0 is this Monday, -4 last Thursday, 7 next
 * Monday. The "Design standup" is the weekday series below.
 */
const MEETINGS: SeedMeeting[] = [
  ["design", "Workshop prep", -4, "14:00", "15:00", "Studio"],
  ["eng", "Infra sync", -3, "10:00", "10:45", "Video call"],
  ["product", "Sprint planning", 0, "10:00", "11:30", "North room"],
  ["management", "Team lunch", 0, "12:30", "13:30", "Canteen"],
  ["management", "Weekly committee", 0, "16:00", "17:00", "Board room"],
  ["eng", "Backend sync", 1, "10:00", "10:45", "Video call"],
  ["marketing", "Campaign kickoff", 1, "11:00", "12:00", "South room"],
  ["product", "User interviews", 1, "15:00", "16:00", "Lab"],
  ["eng", "Bug triage", 2, "11:00", "11:30", "Video call"],
  ["design", "Design critique", 2, "14:00", "15:00", "Studio"],
  ["management", "1:1 with the manager", 2, "16:30", "17:00", "Office"],
  ["product", "Roadmap review", 3, "10:30", "11:30", "North room"],
  ["marketing", "Content review", 3, "13:00", "13:45", "Video call"],
  ["eng", "Deploy window", 3, "17:00", "18:00", "Ops"],
  ["product", "Sprint retro", 4, "10:00", "11:00", "South room"],
  ["design", "Design system sync", 4, "14:00", "15:00", "Studio"],
  ["management", "All-hands", 4, "15:30", "16:15", "Auditorium"],
  ["management", "Q3 kickoff", 7, "10:00", "11:30", "Auditorium"],
  ["design", "Mobile workshop", 8, "14:00", "16:00", "Studio"],
  ["marketing", "Product webinar", 9, "11:00", "12:00", "Video call"],
  ["product", "Sprint planning", 10, "09:30", "11:00", "North room"],
  ["eng", "Demo day", 11, "16:00", "17:00", "Auditorium"],
];

const WEEKDAYS = [1, 2, 3, 4, 5];
const STANDUP_ID = "team-standup";

function seedMeeting(
  monday: string,
  [calendarId, title, offset, start, end, location]: SeedMeeting,
  index: number,
): AgendaEvent {
  const day = addDays(monday, offset);
  return {
    id: `team-${index + 1}`,
    title,
    calendarId,
    start: zonedInstant(day, start),
    end: zonedInstant(day, end),
    location,
    avatar: own(OWNERS, calendarId),
  };
}

/** The weekday series. It started two weeks ago, so last week's days show it too. */
function standup(monday: string): AgendaEvent {
  const first = addDays(monday, -14);
  return {
    id: STANDUP_ID,
    title: "Design standup",
    calendarId: "design",
    start: zonedInstant(first, "09:00"),
    end: zonedInstant(first, "09:15"),
    location: "Video call",
    description:
      "<p>Fifteen minutes, standing: <strong>yesterday</strong>, <strong>today</strong>, what blocks you.</p>",
    /** The standup is at 09:00 in Brussels, whatever the reader's zone. */
    recurrence: {
      frequency: "weekly",
      weekdays: WEEKDAYS,
      timeZone: DEMO_TIME_ZONE,
    },
    avatar: OWNERS.design,
  };
}

/** A few days off and an offsite, for the all-day row and the month bars. */
function allDayEvents(monday: string): AgendaEvent[] {
  return [
    {
      id: "team-offsite",
      title: "Product offsite in Spa",
      calendarId: "product",
      allDay: true,
      start: addDays(monday, 9),
      end: addDays(monday, 10),
      location: "Domaine de Bronromme",
    },
    {
      id: "team-leave-camille",
      title: "Camille R. on leave",
      calendarId: "design",
      allDay: true,
      start: addDays(monday, 3),
      end: addDays(monday, 4),
    },
    {
      id: "team-release",
      title: "Release 4.2",
      calendarId: "eng",
      allDay: true,
      start: addDays(monday, 4),
    },
  ];
}

/** The team's agenda, its dates computed from the current week. */
export function seedTeam(): AgendaEvent[] {
  const monday = currentWeek();
  return [
    standup(monday),
    ...MEETINGS.map((seed, index) => seedMeeting(monday, seed, index)),
    ...allDayEvents(monday),
  ];
}
