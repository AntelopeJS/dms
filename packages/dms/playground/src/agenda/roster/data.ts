import type {
  AgendaCalendar,
  AgendaColor,
  AgendaEvent,
  AgendaResource,
  AgendaResourceGroup,
} from "@antelopejs/interface-dms/base/full-agenda-types";
import { own } from "../own";
import {
  addDays,
  currentWeek,
  daysBetween,
  weekdayOf,
  zonedInstant,
} from "../time";

/** A prestation type: id, label, colour. */
type Prestation = [id: string, label: string, color: AgendaColor];

const PRESTATIONS: Prestation[] = [
  ["work", "Work", "neutral"],
  ["sick", "Sick leave", "#1d6a2a"],
  ["leave", "Leave", "#1a3d99"],
  ["holiday", "Public holiday", "#855600"],
  ["recovery", "Recovery", "#5b3aa6"],
  ["training", "Training", "#14606b"],
];

/** The prestation types, one calendar each. */
export const PRESTATION_CALENDARS: AgendaCalendar[] = PRESTATIONS.map(
  ([id, label, color]) => ({ id, label, color }),
);

const PRESTATION_LABELS = new Map<string, string>(
  PRESTATIONS.map(([id, label]) => [id, label]),
);

/** The store whose roster its own office makes: read-only here. */
export const READ_ONLY_STORE = "LUX";

/** The opening hours of a store's working days, and the weekdays it is open. */
interface StoreHours {
  label: string;
  start: string;
  end: string;
  /** Days of the week it is open (0 Sunday … 6 Saturday). */
  open: number[];
}

const WEEK_DAYS = [1, 2, 3, 4, 5, 6];

interface StoreTable {
  [id: string]: StoreHours;
}

const STORES: StoreTable = {
  NEU: { label: "Neupré", start: "09:30", end: "18:30", open: WEEK_DAYS },
  LIE: { label: "Liège", start: "09:30", end: "18:30", open: WEEK_DAYS },
  SPA: { label: "Spa", start: "10:00", end: "18:00", open: WEEK_DAYS },
  LUX: { label: "Luxembourg", start: "09:00", end: "18:00", open: WEEK_DAYS },
};

/** The stores as groups: Spa starts folded. */
export const ROSTER_GROUPS: AgendaResourceGroup[] = Object.entries(STORES).map(
  ([id, { label }]) => ({
    id,
    label: `${id} · ${label}`,
    description:
      id === READ_ONLY_STORE ? "Rostered by the Luxembourg office" : undefined,
    collapsed: id === "SPA" || undefined,
  }),
);

/** A person: id, name, function, store, hours a week. */
type StaffSeed = [
  id: string,
  name: string,
  role: string,
  store: string,
  hours: number,
];

const STAFF: StaffSeed[] = [
  ["delforge", "Bénédicte Delforge", "Manager", "NEU", 38],
  ["hubert", "Charlotte Hubert", "Sales assistant 1", "NEU", 38],
  ["gillet", "Fanny Gillet", "Sales assistant 2", "NEU", 30],
  ["leroy", "Noémie Leroy", "Sales assistant 3", "NEU", 24],
  ["defays", "Virginie Defays", "Manager", "LIE", 38],
  ["bertrand", "Manon Bertrand", "Sales assistant 1", "LIE", 32],
  ["lecomte", "Pauline Lecomte", "Sales assistant 3", "LIE", 24],
  ["remacle", "Hélène Remacle", "Manager", "SPA", 38],
  ["smets", "Jessica Smets", "Sales assistant 2", "SPA", 30],
  ["willems", "Lisa Willems", "Sales assistant 3", "SPA", 19],
  ["englebert", "Nadia Englebert", "Manager", "LUX", 40],
  ["fraipont", "Joëlle Fraipont", "Sales assistant 2", "LUX", 30],
  ["grosjean", "Marie Grosjean", "Sales assistant 3", "LUX", 20],
];

/** The people the roster is made for, a row each. */
export const ROSTER_RESOURCES: AgendaResource[] = STAFF.map(
  ([id, label, role, store, hours]) => ({
    id,
    label,
    description: `${role} · ${hours} h`,
    group: store,
    editable: store === READ_ONLY_STORE ? false : undefined,
  }),
);

const STORE_OF = new Map<string, string>(
  STAFF.map(([id, , , store]) => [id, store]),
);

/** The store a person belongs to. */
export function storeOfPerson(id: string): string | undefined {
  return STORE_OF.get(id);
}

/** One absence: person, type, first and last day (days after Monday), note. */
type AbsenceSeed = [
  id: string,
  calendarId: string,
  from: number,
  to: number,
  note: string,
];

const ABSENCES: AbsenceSeed[] = [
  ["bertrand", "leave", 0, 5, "Summer holiday"],
  ["leroy", "training", 3, 3, "Cash desk training"],
  ["hubert", "sick", 8, 10, "Three-day certificate"],
  ["smets", "recovery", 11, 11, "September hours made up"],
  ["willems", "holiday", 19, 19, "Public holiday"],
  ["grosjean", "leave", 14, 18, ""],
  ["gillet", "sick", 1, 2, ""],
];

const DAYS_PER_WEEK = 7;
const WEEKS = 3;
const FIVE_DAYS_FROM = 30;
const THREE_DAYS_FROM = 24;
const FIVE_DAYS = 5;
const THREE_DAYS = 3;
const TWO_DAYS = 2;

function workDaysFor(hours: number): number {
  if (hours >= FIVE_DAYS_FROM) return FIVE_DAYS;
  return hours >= THREE_DAYS_FROM ? THREE_DAYS : TWO_DAYS;
}

function absentOn(id: string, offset: number): boolean {
  return ABSENCES.some(
    ([person, , from, to]) => person === id && offset >= from && offset <= to,
  );
}

/** The days a person works in a week: their store's open days, rotated per person and week. */
function workDays(
  index: number,
  monday: string,
  store: StoreHours,
  hours: number,
) {
  const open = Array.from({ length: DAYS_PER_WEEK }, (_, offset) =>
    addDays(monday, offset),
  ).filter((day) => store.open.includes(weekdayOf(day)));
  const week = Math.floor(daysBetween(currentWeek(), monday) / DAYS_PER_WEEK);
  const skip = (index + week) % open.length;
  const rotated = [...open.slice(skip), ...open.slice(0, skip)];
  return rotated.slice(0, workDaysFor(hours)).sort();
}

function shift(id: string, store: StoreHours, day: string): AgendaEvent {
  return {
    id: `roster-${id}-${day}`,
    title: `${store.start}–${store.end}`,
    calendarId: "work",
    resourceIds: [id],
    start: zonedInstant(day, store.start),
    end: zonedInstant(day, store.end),
  };
}

function absence(monday: string, seed: AbsenceSeed): AgendaEvent {
  const [id, calendarId, from, to, note] = seed;
  return {
    id: `roster-${id}-${calendarId}-${from}`,
    title: PRESTATION_LABELS.get(calendarId) ?? calendarId,
    calendarId,
    resourceIds: [id],
    allDay: true,
    start: addDays(monday, from),
    end: addDays(monday, to),
    subtitle: note || undefined,
  };
}

/**
 * The roster of the current week and the two after it, the three weeks the
 * timeline opens on: the shifts of each person, and the absences in their
 * place.
 */
export function seedRoster(): AgendaEvent[] {
  const monday = currentWeek();
  const shifts = STAFF.flatMap(([id, , , store, hours], index) => {
    const hoursOf = own(STORES, store);
    if (!hoursOf) return [];
    return Array.from({ length: WEEKS }, (_, week) =>
      workDays(index, addDays(monday, week * DAYS_PER_WEEK), hoursOf, hours),
    )
      .flat()
      .filter((day) => !absentOn(id, daysBetween(monday, day)))
      .map((day) => shift(id, hoursOf, day));
  });
  return [...shifts, ...ABSENCES.map((seed) => absence(monday, seed))];
}
