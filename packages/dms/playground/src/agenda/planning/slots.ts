import { addDays, weekdayOf, zonedInstant } from "../time";
import { PLANNING_SLOTS } from "./data";

const SATURDAY = 6;
const SUNDAY = 0;

function isWorkingDay(day: string): boolean {
  const weekday = weekdayOf(day);
  return weekday !== SATURDAY && weekday !== SUNDAY;
}

function nextWorkingDay(day: string): string {
  let next = addDays(day, 1);
  while (!isWorkingDay(next)) next = addDays(next, 1);
  return next;
}

/** The working day `count` working days after a Monday (0 is the Monday). */
export function workingDayFrom(monday: string, count: number): string {
  let day = monday;
  for (let step = 0; step < count; step += 1) day = nextWorkingDay(day);
  return day;
}

/** A slot of a day: the day and the slot's index (0 for S1). */
interface SlotPlace {
  day: string;
  index: number;
}

function slotAfter(place: SlotPlace): SlotPlace {
  if (place.index + 1 < PLANNING_SLOTS.length) {
    return { day: place.day, index: place.index + 1 };
  }
  return { day: nextWorkingDay(place.day), index: 0 };
}

/** The start and end of a task. */
export interface TaskSpan {
  start: string;
  end: string;
}

/**
 * The span of a task of `count` slots that starts at slot `index` of `day`.
 * Past the day's last slot it runs on into the next working day's first
 * slots.
 */
export function slotSpan(day: string, index: number, count: number): TaskSpan {
  let last: SlotPlace = { day, index };
  for (let step = 1; step < count; step += 1) last = slotAfter(last);
  const first = PLANNING_SLOTS[index] ?? PLANNING_SLOTS[0];
  const final = PLANNING_SLOTS[last.index] ?? PLANNING_SLOTS[0];
  return {
    start: zonedInstant(day, first?.start ?? "08:00"),
    end: zonedInstant(last.day, final?.end ?? "10:00"),
  };
}
