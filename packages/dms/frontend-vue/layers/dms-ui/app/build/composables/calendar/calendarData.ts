import type {
  CalendarData,
  CalendarEvent,
} from "../../../types/calendar.generated";
import type {
  CalendarChange,
  CalendarSaveResponse,
  CalendarSavedEvent,
} from "../../../types/calendar-save.generated";
import type { CalendarViewRange } from "./calendarModel";
import { applyChange } from "./calendarChanges";
import type { CalendarFacetValues } from "./calendarFilters";

const LIST_SEPARATOR = ",";
const FACET_PARAM_PREFIX = "facet_";

/** The query parameters of a read, by name. */
export interface CalendarQuery {
  [name: string]: string;
}

/** The query `fetchUrl` is read with. */
export function calendarFetchQuery(input: {
  range: Pick<CalendarViewRange, "from" | "to">;
  viewId: string;
  timeZone: string;
  search: string;
  facetValues: CalendarFacetValues;
}): CalendarQuery {
  const query: CalendarQuery = {
    from: input.range.from,
    to: input.range.to,
    view: input.viewId,
    tz: input.timeZone,
  };
  const search = input.search.trim();
  if (search) query.q = search;
  for (const [id, values] of Object.entries(input.facetValues)) {
    if (values.length)
      query[`${FACET_PARAM_PREFIX}${id}`] = values.join(LIST_SEPARATOR);
  }
  return query;
}

/** Lists merged by id: the block's first, in order, each replaced by the answer's of the same id. */
export function mergeById<T extends { id: string }>(
  own: T[] | undefined,
  answered: T[] | undefined,
): T[] {
  if (!answered?.length) return own ?? [];
  const byId = new Map(answered.map((entry) => [entry.id, entry]));
  const merged = (own ?? []).map((entry) => byId.get(entry.id) ?? entry);
  const ownIds = new Set((own ?? []).map((entry) => entry.id));
  return [...merged, ...answered.filter((entry) => !ownIds.has(entry.id))];
}

function withoutTempId(event: CalendarSavedEvent): CalendarEvent {
  const { tempId: _tempId, ...rest } = event;
  return rest;
}

const changedId = (change: CalendarChange) => change.tempId ?? change.id;

/**
 * The data after a save's answer: the answered events in place of the ones
 * of their id or their change's `tempId`, the removed ones gone, and each
 * written change the answer does not show applied as sent. `timeZone` is the
 * calendar's: a series without one of its own moves in it.
 */
export function applySaveAnswer(
  data: CalendarData,
  response: Partial<CalendarSaveResponse>,
  written: CalendarChange[],
  timeZone = "UTC",
): CalendarData {
  const answered = response.events ?? [];
  const replaced = new Set(
    answered.flatMap((event) => [event.id, event.tempId ?? event.id]),
  );
  const removed = new Set(response.removed ?? []);
  let events = data.events.filter(
    (event) => !replaced.has(event.id) && !removed.has(event.id),
  );
  for (const change of written) {
    const id = changedId(change);
    if (id && (replaced.has(id) || removed.has(id))) continue;
    events = applyChange(events, change, timeZone);
  }
  return { ...data, events: [...events, ...answered.map(withoutTempId)] };
}

/** Whether a written change leaves an id the route never named on screen (a new event, a detached occurrence). */
export function leavesLocalId(
  response: Partial<CalendarSaveResponse>,
  written: CalendarChange[],
): boolean {
  const answered = new Set(
    (response.events ?? []).map((event) => event.tempId ?? event.id),
  );
  return written.some((change) => {
    if (change.kind === "create") return !answered.has(change.tempId ?? "");
    return change.scope === "occurrence" && change.kind !== "delete";
  });
}

/**
 * Whether the calendar reads its range again after an answer: an id the route never named stays on screen, or the
 * route says its data changed beyond the changes sent (`refresh`).
 */
export function needsRefresh(
  response: Partial<CalendarSaveResponse>,
  written: CalendarChange[],
): boolean {
  return response.refresh === true || leavesLocalId(response, written);
}

/**
 * The data of one range with nothing of that range left: no event; the
 * categories stay, since they are not the range's. What a range whose read
 * failed is drawn with, so it is never drawn with another range's events.
 */
export function withoutRangeData(data: CalendarData): CalendarData {
  return { ...data, events: [] };
}

/** A save's answer, kept to lay over a read made before it. */
export interface CalendarAnswerLayer {
  /** Its place among the writes (1 for the first). */
  seq: number;
  response: Partial<CalendarSaveResponse>;
  written: CalendarChange[];
}

/** How many answers are kept to lay over older reads. */
export const KEPT_ANSWER_LAYERS = 30;

/**
 * A read with the save answers made after it laid over it (a week read
 * before a move and shown again from cache shows the move).
 */
export function layerAnswers(
  data: CalendarData,
  layers: CalendarAnswerLayer[],
  readAt: number,
  timeZone: string,
): CalendarData {
  return layers
    .filter((layer) => layer.seq > readAt)
    .reduce(
      (current, layer) =>
        applySaveAnswer(current, layer.response, layer.written, timeZone),
      data,
    );
}
