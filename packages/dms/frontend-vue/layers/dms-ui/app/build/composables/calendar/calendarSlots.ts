import type { BlockText } from "#dms-core/app/types/composed-text";
import type { CalendarSlot } from "../../../types/calendar.generated";
import { MINUTES_PER_DAY, parseTimeOfDay } from "./calendarTime";

/** A slot of the options with its times as minutes from midnight. */
export interface ParsedCalendarSlot {
  id: string;
  label: BlockText;
  startMinutes: number;
  endMinutes: number;
}

/** The slots of the options, their times read, in order of start; one that ends before it starts is left out. */
export function parseSlots(
  slots: readonly CalendarSlot[],
): ParsedCalendarSlot[] {
  return slots
    .map((slot) => ({
      id: slot.id,
      label: slot.label,
      startMinutes: parseTimeOfDay(slot.start, 0),
      endMinutes: parseTimeOfDay(slot.end, MINUTES_PER_DAY),
    }))
    .filter((slot) => slot.endMinutes > slot.startMinutes)
    .sort((a, b) => a.startMinutes - b.startMinutes);
}
