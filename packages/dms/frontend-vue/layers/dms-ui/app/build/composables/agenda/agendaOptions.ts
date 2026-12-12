import type { FullAgendaPropsSerialized } from "../../../types/full-agenda.generated";
import type { ResolvedAgendaOptions, ResolvedAgendaView } from "./agendaModel";
import { isBoolean } from "#dms-core/app/utils/type-check";
import { isTimeZone, MINUTES_PER_DAY, parseTimeOfDay } from "./agendaTime";

/** A drag, a click on an empty slot and the details' times snap to this many minutes. */
export const AGENDA_SNAP_MINUTES = 15;
/** A new event lasts this many minutes when it is made by a click. */
export const AGENDA_DEFAULT_DURATION_MINUTES = 60;
/** A day of the month view draws this many chips before "+N more". */
export const AGENDA_MAX_CHIPS_PER_DAY = 3;
/** Pixels of the day-number row at the top of a day of the month view. */
export const AGENDA_MONTH_NUMBER_PX = 28;
/** Below this width in pixels the agenda draws the day view and folds its sidebar. */
export const AGENDA_COMPACT_BELOW = 640;
const DEFAULT_HOUR_HEIGHT = 48;
const DEFAULT_SCROLL_MINUTES = 8 * 60;

/** What the reader's preferences give an agenda that does not say. */
export interface AgendaReaderDefaults {
  timeZone: string;
  weekStartsOn: number;
}

/** The object form of an option that also takes `true` or `false`, else `undefined`. */
export const optionObject = <T extends object>(
  value: T | boolean | undefined,
): T | undefined =>
  value === undefined || isBoolean(value) ? undefined : value;

const WEEK_STARTS: ReadonlyArray<0 | 1 | 6> = [0, 1, 6];

function weekStartOf(value: number | undefined): 0 | 1 | 6 {
  return WEEK_STARTS.find((start) => start === value) ?? 1;
}

/** Editing is on when the block has a `saveUrl`. */
export function isAgendaEditable(raw: FullAgendaPropsSerialized): boolean {
  return Boolean(raw.saveUrl);
}

/**
 * The options with their defaults: editing only with a `saveUrl`, the view's
 * hours and hidden days over the block's, the zone and week start of the
 * reader when the block gives none (an unknown zone is ignored).
 */
export function resolveAgendaOptions(
  raw: FullAgendaPropsSerialized,
  view: ResolvedAgendaView,
  reader: AgendaReaderDefaults,
): ResolvedAgendaOptions {
  const editable = isAgendaEditable(raw);
  const create = optionObject(raw.create) ?? {};
  const dayStartMinutes = parseTimeOfDay(view.dayStart, 0);
  const dayEndMinutes = Math.max(
    parseTimeOfDay(view.dayEnd, MINUTES_PER_DAY),
    dayStartMinutes,
  );
  const scrollMinutes = parseTimeOfDay(
    raw.scrollTime,
    Math.max(DEFAULT_SCROLL_MINUTES, dayStartMinutes),
  );
  return {
    raw,
    editable,
    canCreate: editable && raw.create !== false,
    createTrigger: create.trigger ?? "click",
    dayStartMinutes,
    dayEndMinutes,
    slotMinutes: view.slotMinutes,
    hourHeight: raw.hourHeight ?? DEFAULT_HOUR_HEIGHT,
    scrollMinutes: Math.min(
      Math.max(scrollMinutes, dayStartMinutes),
      dayEndMinutes,
    ),
    weekStartsOn: weekStartOf(raw.weekStartsOn ?? reader.weekStartsOn),
    hiddenDays: view.hiddenDays,
    timeZone: isTimeZone(raw.timeZone) ? raw.timeZone : reader.timeZone,
    fields: raw.fields ?? [],
    eventActions: raw.eventActions ?? [],
    toolbarActions: raw.toolbarActions ?? [],
  };
}
