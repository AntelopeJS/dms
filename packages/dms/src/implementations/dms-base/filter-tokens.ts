import { HTTPResult } from "@antelopejs/interface-api";
import type { Parameters } from "@antelopejs/interface-data-api/components";
import {
  type FilterValue,
  FilterValuesOf,
} from "@antelopejs/interface-data-api/metadata";
import { isString } from "@antelopejs/interface-dms/utils/internal/type-check";

type ListFilters = NonNullable<Parameters.ListParameters["filters"]>;

/** What the tokens of a filter value stand for in one request. */
export interface FilterTokenContext {
  userId?: string;
  now: Date;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const LAST_YEAR = 9999;
const HTTP_BAD_REQUEST = 400;

const TOKEN = /\{\{\s*(user\.id|now)(?:\s*([+-])\s*(\d+)d)?\s*\}\}/g;

function resolveToken(
  context: FilterTokenContext,
  name: string,
  sign: string | undefined,
  days: string | undefined,
): string {
  if (name === "user.id") return context.userId ?? "";
  const offset = sign ? Number(`${sign}${days}`) * DAY_MS : 0;
  const instant = new Date(context.now.getTime() + offset);
  const year = instant.getUTCFullYear();
  if (!(year >= 0 && year <= LAST_YEAR)) {
    throw new HTTPResult(HTTP_BAD_REQUEST, {
      message: "$dms.refusals.table.filter_date_out_of_range",
      params: { days: `${sign}${days}` },
    });
  }
  return instant.toISOString();
}

/**
 * A filter value with its tokens replaced: `{{user.id}}` by the caller's id,
 * `{{now}}` by the current instant, `{{now±Nd}}` by that instant moved by N
 * days (ISO 8601). Refuses with 400 an N that leaves the years 0 to 9999.
 */
export function resolveFilterValueTokens(
  value: string,
  context: FilterTokenContext,
): string {
  return value.replace(
    TOKEN,
    (
      _match,
      name: string,
      sign: string | undefined,
      days: string | undefined,
    ) => resolveToken(context, name, sign, days),
  );
}

/**
 * The list filters with the tokens of their values resolved, so a view
 * written with `{{user.id}}` or `{{now-7d}}` lists — and counts — the rows of
 * the caller, now.
 */
export function resolveFilterTokens(
  filters: Parameters.ListParameters["filters"],
  context: FilterTokenContext,
): Parameters.ListParameters["filters"] {
  if (!filters) return filters;
  const resolved: ListFilters = {};
  for (const [field, filter] of Object.entries(filters)) {
    const values = FilterValuesOf(filter).map(([value, mode]): FilterValue => [
      isString(value) ? resolveFilterValueTokens(value, context) : value,
      mode,
    ]);
    resolved[field] = values.length === 1 ? values[0] : values;
  }
  return resolved;
}
