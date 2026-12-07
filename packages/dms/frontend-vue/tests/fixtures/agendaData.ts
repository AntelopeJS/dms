/**
 * The events the agenda's mount tests read: a team week in Brussels time, a
 * weekly stand-up, and what falls outside every range.
 *
 * @packageDocumentation
 */
import type {
  AgendaCalendar,
  AgendaEvent,
} from "../../layers/dms-ui/app/types/full-agenda.generated";

export const CALENDARS: AgendaCalendar[] = [
  { id: "design", label: "Design", color: "oklch(0.62 0.15 258)" },
  { id: "eng", label: "Engineering", color: "#1A7A4A" },
];

/** Monday 26 October 2026, the first day after the clocks went back in Brussels. */
export const SPRINT: AgendaEvent = {
  id: "e1",
  title: "Sprint planning",
  start: "2026-10-26T09:00:00+01:00",
  end: "2026-10-26T10:00:00+01:00",
  calendarId: "design",
  location: "Room A",
  revision: "r1",
};

export const CRITIQUE: AgendaEvent = {
  id: "e2",
  title: "Design critique",
  start: "2026-10-27T14:00:00+01:00",
  end: "2026-10-27T15:00:00+01:00",
  calendarId: "design",
  location: "Room B",
};

export const BACKEND: AgendaEvent = {
  id: "e3",
  title: "Backend sync",
  start: "2026-10-28T11:00:00+01:00",
  end: "2026-10-28T11:30:00+01:00",
  calendarId: "eng",
  location: "Room A",
};

export const OFFSITE: AgendaEvent = {
  id: "e4",
  title: "Offsite",
  start: "2026-10-29",
  end: "2026-10-30",
  allDay: true,
  calendarId: "eng",
};

/** In the list's 30 days and in no other view. */
export const REVIEW: AgendaEvent = {
  id: "e5",
  title: "Quarter review",
  start: "2026-11-23T10:00:00+01:00",
  end: "2026-11-23T11:00:00+01:00",
};

/** In no view of the week of 26 October. */
export const RETRO: AgendaEvent = {
  id: "e6",
  title: "Year retro",
  start: "2026-12-10T10:00:00+01:00",
  end: "2026-12-10T11:00:00+01:00",
};

/** Every Monday at 09:00 in Brussels, from 19 October: the clocks go back on the 25th. */
export const STANDUP: AgendaEvent = {
  id: "standup",
  title: "Standup",
  start: "2026-10-19T09:00:00+02:00",
  end: "2026-10-19T09:15:00+02:00",
  recurrence: { frequency: "weekly", timeZone: "Europe/Brussels" },
  revision: "s1",
};

export const WEEK_EVENTS = [SPRINT, CRITIQUE, BACKEND, OFFSITE, REVIEW, RETRO];
