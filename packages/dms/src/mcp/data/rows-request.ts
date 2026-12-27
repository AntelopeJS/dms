import { z } from "zod";
import { MIN_SEARCH_LENGTH } from "../../implementations/dms-base/services";
import {
  ARCHIVED_QUERY_KEY,
  DEFAULT_FILTER_MODE,
  FILTER_QUERY_PREFIX,
  PERIOD_QUERY_KEYS,
  RANGE_QUERY_KEYS,
  SEARCH_QUERY_KEY,
  SHOW_ARCHIVED_QUERY_KEY,
  SORT_DIRECTION_QUERY_KEY,
  SORT_KEY_QUERY_KEY,
  SOURCE_URL_TOKEN,
  TABLE_LIST_SUFFIX,
} from "./constants";
import type { DataSource, DataTable } from "./layouts";
import { DataRefusal } from "./refusal";

const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const FILTER_MODE_PATTERN = /([^:]+):(.*)/;

const ArchivedSchema = z.enum(["active", "archived"]);
const RangeSchema = z.object({
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).optional(),
});

/**
 * Where a rows request reads, as the user: the table's route and the query it
 * is sent, and the rows to keep when that route answers them all at once.
 */
export interface RowsRequest {
  pathAndQuery: string;
  slice?: z.infer<typeof RangeSchema>;
}

function badRequest(reason: string, detail: string): DataRefusal {
  return new DataRefusal(HTTP_BAD_REQUEST, reason, detail);
}

function notSupported(what: string): DataRefusal {
  return badRequest(
    "not_supported",
    `This table's route cannot ${what} its rows: load them with data_load and ${what} them in data_compute.`,
  );
}

function redactedRefusal(detail: string): DataRefusal {
  return badRequest(
    "redacted",
    `${detail} Answer without it, and tell the user it is hidden from AI.`,
  );
}

function redactedColumnRefusal(field: string): DataRefusal {
  return redactedRefusal(
    `The column "${field}" is hidden from AI: its values are never read, filtered or sorted.`,
  );
}

function isRedacted(table: DataTable, field: string): boolean {
  return table.columns.some(
    (column) => column.field === field && column.redacted === true,
  );
}

function forwardFilters(
  table: DataTable,
  query: URLSearchParams,
  forwarded: URLSearchParams,
): void {
  for (const [key, value] of query) {
    if (!key.startsWith(FILTER_QUERY_PREFIX)) continue;
    const field = key.slice(FILTER_QUERY_PREFIX.length);
    if (isRedacted(table, field)) {
      throw redactedColumnRefusal(field);
    }
    const column = table.columns.find((c) => c.field === field);
    if (column === undefined) {
      throw badRequest(
        "unknown_filter",
        `The table has no column "${field}": filter on a field data_describe_page lists.`,
      );
    }
    if (column.filterModes.length === 0) {
      throw badRequest(
        "not_filterable",
        `The column "${field}" cannot be filtered: load the rows with data_load and filter them in data_compute.`,
      );
    }
    const mode = FILTER_MODE_PATTERN.exec(value)?.[1] ?? DEFAULT_FILTER_MODE;
    if (!column.filterModes.includes(mode)) {
      throw badRequest(
        "unknown_filter_mode",
        `The column "${field}" filters with ${column.filterModes.join(", ")}, not "${mode}".`,
      );
    }
    forwarded.append(key, value);
  }
}

function forwardSort(
  table: DataTable,
  query: URLSearchParams,
  forwarded: URLSearchParams,
): void {
  const sortKey = query.get(SORT_KEY_QUERY_KEY);
  if (sortKey === null) return;
  if (isRedacted(table, sortKey)) {
    throw redactedColumnRefusal(sortKey);
  }
  if (table.source !== undefined && !table.source.sort) {
    throw notSupported("sort");
  }
  if (!table.columns.some((c) => c.field === sortKey && c.sortable)) {
    throw badRequest(
      "not_sortable",
      `The column "${sortKey}" cannot be sorted on.`,
    );
  }
  forwarded.set(SORT_KEY_QUERY_KEY, sortKey);
  const direction = query.get(SORT_DIRECTION_QUERY_KEY);
  if (direction !== null) forwarded.set(SORT_DIRECTION_QUERY_KEY, direction);
}

function forwardSearch(
  table: DataTable,
  query: URLSearchParams,
  forwarded: URLSearchParams,
): void {
  const search = query.get(SEARCH_QUERY_KEY);
  if (search === null) return;
  if (table.columns.some((column) => column.redacted === true)) {
    throw redactedRefusal(
      "This table has a column hidden from AI, which a search could match, so it cannot be searched: filter on a column that is not redacted instead.",
    );
  }
  if (table.source !== undefined && !table.source.search) {
    throw notSupported("search");
  }
  if (!table.searchable) {
    throw badRequest(
      "not_searchable",
      "This table cannot be searched: filter on a column data_describe_page lists, or load the rows with data_load and search them in data_compute.",
    );
  }
  if (table.source === undefined && search.length < MIN_SEARCH_LENGTH) {
    throw badRequest(
      "search_too_short",
      `A search needs at least ${MIN_SEARCH_LENGTH} characters, or the table answers every row: search a longer term, or leave \`search\` out.`,
    );
  }
  forwarded.set(SEARCH_QUERY_KEY, search);
}

function forwardRange(query: URLSearchParams, forwarded: URLSearchParams) {
  for (const key of RANGE_QUERY_KEYS) {
    const value = query.get(key);
    if (value !== null) forwarded.set(key, value);
  }
}

function noArchive(): DataRefusal {
  return badRequest(
    "no_archive",
    "This table has no archive: all its rows are active, read it without `archived`.",
  );
}

function showArchived(
  table: DataTable,
  query: URLSearchParams,
): "true" | "false" | undefined {
  const asked = query.get(ARCHIVED_QUERY_KEY);
  if (table.archive === undefined) {
    if (asked === null || asked === "active") return undefined;
    throw noArchive();
  }
  const archived = ArchivedSchema.safeParse(asked ?? "active");
  if (!archived.success) {
    throw badRequest("bad_archived", "`archived` is `active` or `archived`.");
  }
  if (archived.data === "active") return "false";
  if (!table.archive.canView) {
    throw new DataRefusal(
      HTTP_FORBIDDEN,
      "archive_forbidden",
      "The user may not view this table's archived rows.",
    );
  }
  return "true";
}

function withQuery(location: string, query: URLSearchParams): string {
  const mark = location.indexOf("?");
  if (mark === -1) return `${location}?${query.toString()}`;
  const merged = new URLSearchParams(location.slice(mark + 1));
  for (const [key, value] of query) merged.append(key, value);
  return `${location.slice(0, mark)}?${merged.toString()}`;
}

/**
 * The period the rows are read over. A block is refused without the one its
 * selector would send: its route would answer every period, which is not the
 * figure on screen.
 */
function forwardPeriod(
  table: DataTable,
  query: URLSearchParams,
  forwarded: URLSearchParams,
): void {
  const asked = PERIOD_QUERY_KEYS.filter((key) => query.has(key));
  const isFollowing = table.source?.periodScope !== undefined;
  if (asked.length > 0 && !isFollowing) {
    throw badRequest(
      "no_period",
      "This table follows no period of its page: read it without `period`.",
    );
  }
  if (asked.length === 0 && isFollowing && table.block !== undefined) {
    const { preset, comparison } = table.block.period ?? {};
    throw badRequest(
      "period_required",
      `This block follows the period picked on its page, which opens on "${preset ?? "its first preset"}" compared with "${comparison ?? "its first comparison"}": give the \`period\` to read, and say which one the answer covers.`,
    );
  }
  for (const key of asked) forwarded.set(key, query.get(key) ?? "");
}

function sourceRequest(
  source: DataSource,
  query: URLSearchParams,
  forwarded: URLSearchParams,
): RowsRequest {
  if (source.fetchUrl.includes(SOURCE_URL_TOKEN)) {
    throw badRequest(
      "not_supported",
      "This table's route depends on the page's URL, which the data tools do not open.",
    );
  }
  if (query.has(ARCHIVED_QUERY_KEY)) throw noArchive();
  if (source.paginate) {
    forwardRange(query, forwarded);
    return { pathAndQuery: withQuery(source.fetchUrl, forwarded) };
  }
  const range = RangeSchema.safeParse({
    offset: query.get("offset") ?? undefined,
    limit: query.get("limit") ?? undefined,
  });
  if (!range.success) {
    throw badRequest("bad_range", "`offset` and `limit` are whole numbers.");
  }
  return {
    pathAndQuery: withQuery(source.fetchUrl, forwarded),
    slice: range.data,
  };
}

/**
 * The request reading one page of a table's rows. A block no agent may read
 * is refused. A filter, a sort or a search the table does not serve, and a
 * search shorter than the list route applies, is refused rather than dropped,
 * so a bad one never reads as a valid unfiltered answer. A table in archive
 * mode is always sent which rows it lists, active ones unless `archived` asks
 * for the archived ones; a source table's route is sent only what it handles
 * itself.
 */
export function rowsRequest(
  table: DataTable,
  query: URLSearchParams,
): RowsRequest {
  const refusal = table.block?.refusal;
  if (refusal !== undefined) throw badRequest(refusal.reason, refusal.detail);
  const forwarded = new URLSearchParams();
  forwardPeriod(table, query, forwarded);
  forwardFilters(table, query, forwarded);
  forwardSort(table, query, forwarded);
  forwardSearch(table, query, forwarded);
  if (table.source !== undefined) {
    return sourceRequest(table.source, query, forwarded);
  }
  forwardRange(query, forwarded);
  const archived = showArchived(table, query);
  if (archived !== undefined) forwarded.set(SHOW_ARCHIVED_QUERY_KEY, archived);
  return {
    pathAndQuery: `${table.location}${TABLE_LIST_SUFFIX}?${forwarded.toString()}`,
  };
}
