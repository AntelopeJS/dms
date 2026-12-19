import type { CalendarOccurrence } from "./calendarModel";
import type { CalendarDropTarget } from "./calendarDragModel";
import type { CalendarOccurrenceDrag } from "./calendarDragBasics";
import { MINUTES_PER_DAY, MINUTE_MS } from "./calendarTime";
import { shiftShownDay } from "./calendarRange";

/** What a key moves: whole days, or snaps of time. */
export interface CalendarKeyStep {
  days: number;
  snaps: number;
}

export const CALENDAR_KEY_STEPS = new Map<string, CalendarKeyStep>([
  ["ArrowUp", { days: 0, snaps: -1 }],
  ["ArrowDown", { days: 0, snaps: 1 }],
  ["ArrowLeft", { days: -1, snaps: 0 }],
  ["ArrowRight", { days: 1, snaps: 0 }],
]);

/** What a key's move reads of the view. */
export interface CalendarNudgeContext {
  snapMinutes: number;
  /** The days the view leaves out: a day step jumps over them. */
  hiddenDays: number[];
  timeZone: string;
}

/** The step of a key event, when it is one (Alt held, an arrow). */
export function keyStep(event: KeyboardEvent): CalendarKeyStep | null {
  if (!event.altKey) return null;
  return CALENDAR_KEY_STEPS.get(event.key) ?? null;
}

/** The drag a key stands for, from where the event is. */
export function nudgeSource(
  occurrence: CalendarOccurrence,
  isResize: boolean,
): CalendarOccurrenceDrag {
  const kind = isResize ? "resizeEnd" : "move";
  const origin: CalendarDropTarget = occurrence.allDay
    ? { day: occurrence.startDay, asAllDay: true }
    : {
        day: occurrence.startDay,
        minutes: occurrence.startMinutes,
        instant: isResize ? occurrence.end : occurrence.start,
      };
  return { kind, occurrence, origin };
}

/** Where a key sends the event (or its end). */
export function nudgeTarget(
  occurrence: CalendarOccurrence,
  step: CalendarKeyStep,
  isResize: boolean,
  context: CalendarNudgeContext,
): CalendarDropTarget {
  const delta = step.snaps * Math.max(context.snapMinutes, 1);
  if (isResize) {
    const end =
      occurrence.endMinutes === 0 ? MINUTES_PER_DAY : occurrence.endMinutes;
    return {
      day: occurrence.endDay,
      minutes: end + delta,
      instant: occurrence.end + delta * MINUTE_MS,
    };
  }
  if (occurrence.allDay || step.days) {
    const day = step.days
      ? shiftShownDay(occurrence.startDay, step.days, context.hiddenDays)
      : occurrence.startDay;
    return occurrence.allDay
      ? { day, asAllDay: true }
      : { day, minutes: occurrence.startMinutes };
  }
  return {
    day: occurrence.startDay,
    minutes: occurrence.startMinutes + delta,
    instant: occurrence.start + delta * MINUTE_MS,
  };
}
