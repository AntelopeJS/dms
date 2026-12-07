import type {
  AgendaData,
  AgendaEvent,
} from "../../../types/full-agenda.generated";
import type {
  AgendaChange,
  AgendaSaveResponse,
  AgendaSavedEvent,
} from "../../../types/full-agenda-save.generated";
import type { AgendaRange } from "./agendaModel";
import { applyChange } from "./agendaChanges";
import type { AgendaFacetValues } from "./agendaFilters";

const LIST_SEPARATOR = ",";
const FACET_PARAM_PREFIX = "facet_";

/** The query parameters of a read, by name. */
export interface AgendaQuery {
  [name: string]: string;
}

/** The query `fetchUrl` is read with. */
export function agendaFetchQuery(input: {
  range: Pick<AgendaRange, "from" | "to">;
  viewId: string;
  timeZone: string;
  search: string;
  facetValues: AgendaFacetValues;
}): AgendaQuery {
  const query: AgendaQuery = {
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

/** A saved event without the `tempId` it was answered with. */
function withoutTempId(event: AgendaSavedEvent): AgendaEvent {
  const { tempId: _tempId, ...rest } = event;
  return rest;
}

const changedId = (change: AgendaChange) => change.tempId ?? change.id;

/**
 * The data after a save's answer: the answered events in place of the ones
 * of their id or their change's `tempId`, the removed ones gone, and each
 * written change the answer does not show applied as sent. `timeZone` is the
 * agenda's: a series without one of its own moves in it.
 */
export function applySaveAnswer(
  data: AgendaData,
  response: Partial<AgendaSaveResponse>,
  written: AgendaChange[],
  timeZone = "UTC",
): AgendaData {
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
  response: Partial<AgendaSaveResponse>,
  written: AgendaChange[],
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
 * Whether the agenda reads its range again after an answer: an id the route never named stays on screen, or the
 * route says its data changed beyond the changes sent (`refresh`).
 */
export function needsRefresh(
  response: Partial<AgendaSaveResponse>,
  written: AgendaChange[],
): boolean {
  return response.refresh === true || leavesLocalId(response, written);
}

/**
 * The data of one range with nothing of that range left: no event; the
 * calendars stay, since they are not the range's. What a range whose read
 * failed is drawn with, so it is never drawn with another range's events.
 */
export function withoutRangeData(data: AgendaData): AgendaData {
  return { ...data, events: [] };
}

/** A save's answer, kept to lay over a read made before it. */
export interface AgendaAnswerLayer {
  /** Its place among the writes (1 for the first). */
  seq: number;
  response: Partial<AgendaSaveResponse>;
  written: AgendaChange[];
}

/** How many answers are kept to lay over older reads. */
export const KEPT_ANSWER_LAYERS = 30;

/**
 * A read with the save answers made after it laid over it (a week read
 * before a move and shown again from cache shows the move).
 */
export function layerAnswers(
  data: AgendaData,
  layers: AgendaAnswerLayer[],
  readAt: number,
  timeZone: string,
): AgendaData {
  return layers
    .filter((layer) => layer.seq > readAt)
    .reduce(
      (current, layer) =>
        applySaveAnswer(current, layer.response, layer.written, timeZone),
      data,
    );
}
