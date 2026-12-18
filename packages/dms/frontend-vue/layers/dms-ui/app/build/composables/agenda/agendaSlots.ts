import type { BlockText } from "#dms-core/app/types/composed-text";
import type { AgendaSlot } from "../../../types/full-agenda.generated";
import { MINUTES_PER_DAY, parseTimeOfDay } from "./agendaTime";

/** A slot of the options with its times as minutes from midnight. */
export interface ParsedAgendaSlot {
  id: string;
  label: BlockText;
  startMinutes: number;
  endMinutes: number;
}

/** The slots of the options, their times read, in order of start; one that ends before it starts is left out. */
export function parseSlots(slots: readonly AgendaSlot[]): ParsedAgendaSlot[] {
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
