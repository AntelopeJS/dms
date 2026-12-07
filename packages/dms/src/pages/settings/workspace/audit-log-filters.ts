import { HTTPResult } from "@antelopejs/interface-api";
import type {
  AuditAction,
  AuditActorKind,
  AuditChoiceFilter,
  AuditEventQuery,
  AuditTextFilter,
} from "@antelopejs/interface-dms/audit-trail";
import { z } from "zod";

const HTTP_BAD_REQUEST = 400;
const FILTER_VALUE = /^(?<mode>[a-z_]+):(?<value>.*)$/s;
const CALENDAR_DAY = /^\d{4}-\d{2}-\d{2}$/;
const EPOCH_MILLISECONDS = /^\d+$/;
const TEXT_MODES = ["is", "is_not", "contains", "not_contains"] as const;
/** Each text column the audit log filters on, and the query field it sets. */
const TEXT_COLUMNS = [
  ["table", "table"],
  ["recordId", "recordId"],
  ["actorId", "actorId"],
  ["actor", "actorName"],
] as const;
const CHOICE_MODES = z.enum(["is", "is_not"]);
const ACTIONS: z.ZodType<AuditAction> = z.enum([
  "create",
  "update",
  "delete",
  "archive",
  "restore",
  "action",
]);
const ACTOR_KINDS: z.ZodType<AuditActorKind> = z.enum([
  "user",
  "agent",
  "system",
]);
const EMPTY = "is_empty";
const NOT_EMPTY = "is_not_empty";

/** The part of an audit query the audit log's column filters set. */
export type AuditLogFilters = Pick<
  AuditEventQuery,
  | "table"
  | "recordId"
  | "actorId"
  | "actorName"
  | "actorKind"
  | "action"
  | "from"
  | "to"
>;

/** The filters left no event to list: an `is_empty` on a field every event sets. */
export const NO_EVENTS: unique symbol = Symbol("no audit events");

function refused(column: string, filter: string): HTTPResult {
  return new HTTPResult(HTTP_BAD_REQUEST, {
    message: "$dms.refusals.audit_log.unsupported_filter",
    params: { column, filter },
  });
}

function filterOf(
  query: URLSearchParams,
  column: string,
): { mode: string; value: string } | undefined {
  const text = query.get(`filter_${column}`);
  if (text === null) return undefined;
  const match = FILTER_VALUE.exec(text);
  if (!match?.groups) throw refused(column, text);
  return { mode: match.groups.mode, value: match.groups.value };
}

function isTextMode(mode: string): mode is (typeof TEXT_MODES)[number] {
  return TEXT_MODES.some((known) => known === mode);
}

function textFilterOf(
  query: URLSearchParams,
  column: string,
): AuditTextFilter | typeof NO_EVENTS | undefined {
  const filter = filterOf(query, column);
  if (!filter || filter.mode === NOT_EMPTY) return undefined;
  if (filter.mode === EMPTY) return NO_EVENTS;
  if (!isTextMode(filter.mode)) throw refused(column, filter.mode);
  return { mode: filter.mode, value: filter.value };
}

function choiceFilterOf<T extends string>(
  query: URLSearchParams,
  column: string,
  values: z.ZodType<T>,
): AuditChoiceFilter<T> | typeof NO_EVENTS | undefined {
  const filter = filterOf(query, column);
  if (!filter || filter.mode === NOT_EMPTY) return undefined;
  if (filter.mode === EMPTY) return NO_EVENTS;
  const mode = CHOICE_MODES.safeParse(filter.mode).data;
  if (!mode) throw refused(column, filter.mode);
  const value = values.safeParse(filter.value).data;
  if (value === undefined) throw refused(column, filter.value);
  return { mode, value };
}

/** A date filter value, and whether it named a whole calendar day. */
interface FilterDate {
  date: Date;
  isDay: boolean;
}

/** A date as the date picker sends it: a calendar day, an ISO instant or epoch milliseconds. */
function dateOf(text: string): FilterDate {
  const trimmed = text.trim();
  const isDay = CALENDAR_DAY.test(trimmed);
  const date = EPOCH_MILLISECONDS.test(trimmed)
    ? new Date(Number(trimmed))
    : new Date(isDay ? `${trimmed}T00:00:00.000Z` : trimmed);
  if (Number.isNaN(date.getTime())) throw refused("at", text);
  return { date, isDay };
}

function startOfUtcDay(date: Date): Date {
  const start = new Date(date);
  start.setUTCHours(0, 0, 0, 0);
  return start;
}

function nextUtcDay(date: Date): Date {
  const next = startOfUtcDay(date);
  next.setUTCDate(next.getUTCDate() + 1);
  return next;
}

/**
 * The bounds of `filter_at`, read as a date column reads them: `is` and
 * `is_between` take whole UTC days, the end day included; `greater_than` a
 * day starts at the next day and `less_than` a day ends before it, while an
 * instant bounds them at that instant.
 */
function dateRangeOf(
  query: URLSearchParams,
): Pick<AuditEventQuery, "from" | "to"> | typeof NO_EVENTS {
  const filter = filterOf(query, "at");
  if (!filter || filter.mode === NOT_EMPTY) return {};
  switch (filter.mode) {
    case EMPTY:
      return NO_EVENTS;
    case "is": {
      const { date } = dateOf(filter.value);
      return { from: startOfUtcDay(date), to: nextUtcDay(date) };
    }
    case "is_between": {
      const bounds = filter.value.split(",");
      if (bounds.length !== 2) throw refused("at", filter.value);
      const [start, end] = bounds.map((bound) => dateOf(bound).date);
      return { from: startOfUtcDay(start), to: nextUtcDay(end) };
    }
    case "greater_than": {
      const { date, isDay } = dateOf(filter.value);
      return { from: isDay ? nextUtcDay(date) : new Date(date.getTime() + 1) };
    }
    case "less_than": {
      const { date, isDay } = dateOf(filter.value);
      return { to: isDay ? startOfUtcDay(date) : date };
    }
    default:
      throw refused("at", filter.mode);
  }
}

/**
 * The audit query the audit log's `filter_<column>` parameters ask for, or
 * {@link NO_EVENTS} when they match no event.
 *
 * @throws HTTPResult 400 for a mode the column does not offer or a value it cannot read
 */
export function auditLogFiltersOf(
  query: URLSearchParams,
): AuditLogFilters | typeof NO_EVENTS {
  const range = dateRangeOf(query);
  if (range === NO_EVENTS) return NO_EVENTS;
  const filters: AuditLogFilters = { ...range };
  for (const [column, field] of TEXT_COLUMNS) {
    const filter = textFilterOf(query, column);
    if (filter === NO_EVENTS) return NO_EVENTS;
    if (filter !== undefined) filters[field] = filter;
  }
  const action = choiceFilterOf(query, "action", ACTIONS);
  const actorKind = choiceFilterOf(query, "actorKind", ACTOR_KINDS);
  if (action === NO_EVENTS || actorKind === NO_EVENTS) return NO_EVENTS;
  if (action) filters.action = action;
  if (actorKind) filters.actorKind = actorKind;
  return filters;
}
