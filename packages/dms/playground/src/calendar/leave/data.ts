import type {
  CalendarCategory,
  CalendarEvent,
  CalendarFieldOption,
} from "@antelopejs/interface-dms/base/calendar-types";
import { addDays, currentYear } from "../time";

/** The team, in the order the form lists them. */
export const LEAVE_PEOPLE = [
  "Camille",
  "Yanis",
  "Lena",
  "Tom",
  "Ines",
  "Marc",
] as const;

/** The people as the choices of the form's person field. */
export const LEAVE_PEOPLE_OPTIONS: CalendarFieldOption[] = LEAVE_PEOPLE.map(
  (name) => ({ value: name, label: name }),
);

/** The kinds of leave, one category each. */
export const LEAVE_CATEGORIES: CalendarCategory[] = [
  {
    id: "paid",
    label: "Paid leave",
    color: "success",
    icon: "i-ph-umbrella-simple",
  },
  {
    id: "sick",
    label: "Sick leave",
    color: "error",
    icon: "i-ph-first-aid-kit",
  },
  {
    id: "training",
    label: "Training",
    color: "info",
    icon: "i-ph-graduation-cap",
  },
];

/** A leave: who, which category, the month and day it starts on, and how many days it lasts. */
type SeedLeave = [
  person: string,
  categoryId: string,
  month: number,
  day: number,
  days: number,
];

const LEAVES: SeedLeave[] = [
  ["Ines", "paid", 1, 5, 4],
  ["Camille", "paid", 2, 16, 5],
  ["Lena", "training", 3, 9, 3],
  ["Yanis", "paid", 4, 6, 5],
  ["Marc", "paid", 4, 27, 5],
  ["Tom", "paid", 5, 4, 5],
  ["Ines", "training", 6, 15, 2],
  ["Camille", "paid", 7, 13, 10],
  ["Ines", "paid", 7, 27, 10],
  ["Lena", "paid", 8, 3, 14],
  ["Yanis", "sick", 9, 21, 3],
  ["Camille", "training", 10, 5, 2],
  ["Marc", "paid", 10, 19, 5],
  ["Tom", "sick", 11, 9, 4],
  ["Yanis", "paid", 12, 21, 8],
];

const PAD = 2;
const pad = (value: number) => String(value).padStart(PAD, "0");

function leave(
  year: number,
  [person, categoryId, month, day, days]: SeedLeave,
  index: number,
): CalendarEvent {
  const first = `${year}-${pad(month)}-${pad(day)}`;
  return {
    id: `leave-${index + 1}`,
    title: person,
    categoryId,
    allDay: true,
    start: first,
    end: addDays(first, days - 1),
  };
}

/** The team's leave over the current year, its dates computed from today. */
export function seedLeave(): CalendarEvent[] {
  const year = currentYear();
  return LEAVES.map((seed, index) => leave(year, seed, index));
}
