import { copyField, PATCH_FIELDS } from "./calendarPatchFields";
import type { CalendarEvent } from "../../../types/calendar.generated";
import type { CalendarEventPatch } from "../../../types/calendar-save.generated";

/** `next` over `patch`, their `data` merged field by field. */
export function mergePatch(
  patch: CalendarEventPatch | undefined,
  next: CalendarEventPatch | undefined,
): CalendarEventPatch {
  const merged: CalendarEventPatch = { ...patch, ...next };
  if (patch?.data || next?.data)
    merged.data = { ...patch?.data, ...next?.data };
  return merged;
}

/** A patch without its `undefined` entries: an absent value never overrides one given. */
export function withoutAbsent(
  patch: CalendarEventPatch | undefined,
): CalendarEventPatch {
  const result: CalendarEventPatch = {};
  if (!patch) return result;
  for (const key of PATCH_FIELDS)
    if (patch[key] !== undefined) copyField(result, patch, key);
  if (patch.data !== undefined) result.data = patch.data;
  return result;
}

const CLEARABLE_EVENT_FIELDS = [
  "end",
  "categoryId",
  "location",
  "description",
] as const;

/** An event with a patch's fields over its own; a field (or `data` key) set to `null` is cleared. */
export function patchEvent(
  event: CalendarEvent,
  patch: CalendarEventPatch | undefined,
): CalendarEvent {
  if (!patch) return event;
  const merged: CalendarEvent = { ...event };
  if (patch.title !== undefined) merged.title = patch.title;
  if (patch.start !== undefined) merged.start = patch.start;
  if (patch.allDay !== undefined) merged.allDay = patch.allDay;
  if (patch.resourceIds !== undefined) merged.resourceIds = patch.resourceIds;
  for (const key of CLEARABLE_EVENT_FIELDS)
    if (Object.hasOwn(patch, key)) merged[key] = patch[key] ?? undefined;
  if (!patch.data) return merged;
  return {
    ...merged,
    data: Object.fromEntries(
      Object.entries({ ...event.data, ...patch.data }).filter(
        ([, value]) => value !== null,
      ),
    ),
  };
}
