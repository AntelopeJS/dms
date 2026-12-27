import { get } from "@nuxt/ui/runtime/utils/index.js";
import { computed } from "vue";
import { stringifyQuery, withQuery } from "ufo";
import { interpolateUrl } from "#dms-core/app/utils/url-interpolation";
import { isString } from "#dms-core/app/utils/type-check";
import type {
  TableViewColumn,
  TableViewListResponse,
  TableViewSourceConfig,
} from "../../../composables/table-view/types";
import {
  type ReplaceUrlVariablesContext,
  resolveUrlVariables,
} from "../../utils/urlVariables";
import type { RowActionRule } from "#dms-core/app/types/row-action";
import { compareValues, textOf } from "./utils/compareValues";
import { pinRows, pinRowsBySpan } from "./utils/pinnedRows";
import { rowKeyOf } from "../table/utils/rowId";
import { DEFAULT_ROW_ID_KEY } from "./tableRowActionValues";
import {
  appendPeriodToUrl,
  usePeriodScope,
} from "#dms-core/app/composables/period/usePeriodScope";

type Query = Record<string, string | number | boolean | string[] | undefined>;

/** One count of a batch: its id and its list query. */
export interface TableCountQuery {
  id: string;
  query: Query;
}

export interface TableRowsOptions {
  api: ReturnType<typeof $fetch.create>;
  /** Data API location of the controller (`<location>/list`…). */
  location: string;
  /** A `TableView.fromSource` table's route, instead of a controller. */
  source?: TableViewSourceConfig;
  columns: TableViewColumn[];
  /** The field that holds a row's id, `_id` by default. */
  rowIdKey?: string;
  /**
   * The page route a source's `fetchUrl` names: its parameters and query,
   * read again on every request.
   */
  route?: () => ReplaceUrlVariablesContext;
  /**
   * The rows listed first whatever the sort (backend `pinnedRows`), read on
   * every request: `undefined` while the display pins nothing.
   */
  pinnedRows?: () => RowActionRule | undefined;
}

const FILTER_PREFIX = "filter_";
const SEARCH_KEY = "search";
const SORT_KEYS = ["sortKey", "sortDirection", "groupOrder"];
const PAGE_KEYS = ["offset", "limit"];
const DESCENDING = "desc";
/**
 * Sent while a `liveHold` table is held: the moment its rows were frozen, on
 * the browser's clock, for a route to answer the rows as they stood then.
 */
export const LIVE_HELD_AT_QUERY_KEY = "liveHeldAt";
const NO_ROUTE_VALUES: ReplaceUrlVariablesContext = { routeQuery: {} };
const MAX_BATCH_COUNT_QUERIES = 50;
const MAX_BATCH_COUNT_TARGET_BYTES = 8_192;

function encodeCountQuery({ id, query }: TableCountQuery): string {
  const values = Object.fromEntries(
    Object.entries(query)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [
        key,
        Array.isArray(value) ? value.map(String) : String(value),
      ]),
  );
  return `${encodeURIComponent(id)}?${stringifyQuery(values)}`;
}

function countBatchTargetBytes(location: string, entries: string[]): number {
  const url = new URL(location, "http://dms.invalid");
  const target = withQuery(url.pathname + url.search, { query: entries });
  return new TextEncoder().encode(target).byteLength;
}

function packCountQueries(
  location: string,
  queries: TableCountQuery[],
): string[][] {
  const batches: string[][] = [];
  let batch: string[] = [];
  for (const entry of queries.map(encodeCountQuery)) {
    if (
      batch.length > 0 &&
      (batch.length >= MAX_BATCH_COUNT_QUERIES ||
        countBatchTargetBytes(location, [...batch, entry]) >
          MAX_BATCH_COUNT_TARGET_BYTES)
    ) {
      batches.push(batch);
      batch = [];
    }
    batch.push(entry);
  }
  batches.push(batch);
  return batches;
}

type SourceCapabilities = TableViewSourceConfig["capabilities"];

/** The archive toggle's side of the rows, `true` for the archived ones. */
const SHOW_ARCHIVED_QUERY_KEY = "showArchived";

/** The query keys a source route receives whatever its capabilities. */
const ALWAYS_SENT_QUERY_KEYS: ReadonlySet<string> = new Set([
  LIVE_HELD_AT_QUERY_KEY,
  SHOW_ARCHIVED_QUERY_KEY,
]);

const QUERY_KEY_CAPABILITIES: Array<
  [matches: (key: string) => boolean, capability: keyof SourceCapabilities]
> = [
  [(key) => key.startsWith(FILTER_PREFIX), "filter"],
  [(key) => key === SEARCH_KEY, "search"],
  [(key) => SORT_KEYS.includes(key), "sort"],
  [(key) => PAGE_KEYS.includes(key), "paginate"],
];

/**
 * The part of the list query a source route handles, by its capabilities: a
 * key no capability names never reaches it. The live hold's bound always
 * does, and so does the archive toggle's `showArchived`, which only a table
 * in archive mode sends, as a mockup's table is: a route not reading them
 * lists as usual.
 */
export function sourceRouteQuery(
  query: Query,
  capabilities: SourceCapabilities,
): Query {
  return Object.fromEntries(
    Object.entries(query).filter(([key]) => {
      if (ALWAYS_SENT_QUERY_KEYS.has(key)) return true;
      const entry = QUERY_KEY_CAPABILITIES.find(([matches]) => matches(key));
      return !!entry && !!capabilities[entry[1]];
    }),
  );
}

/**
 * The rows the browser narrows, sorts and pages itself, for what the source
 * route left to it: a search over the listed columns' text, the sort on one
 * column, the page. The pinned rows lead before the page is cut, so they
 * open the first one.
 */
export function processSourceRows<T extends Record<string, unknown>>(
  rows: T[],
  query: Query,
  capabilities: SourceCapabilities,
  columns: TableViewColumn[],
  pinnedRows?: RowActionRule,
): TableViewListResponse<T> {
  let processed = rows;
  const search = isString(query.search) ? query.search.trim() : "";
  if (!capabilities.search && search) {
    const needle = search.toLocaleLowerCase();
    const keys = columns.map((column) => column.accessorKey);
    processed = processed.filter((row) =>
      keys.some((key) =>
        textOf(get(row, key)).toLocaleLowerCase().includes(needle),
      ),
    );
  }
  const sortKey = isString(query.sortKey) ? query.sortKey : "";
  if (!capabilities.sort && sortKey) {
    const direction = query.sortDirection === DESCENDING ? -1 : 1;
    processed = [...processed].sort(
      (a, b) => direction * compareValues(get(a, sortKey), get(b, sortKey)),
    );
  }
  processed = pinRows(processed, pinnedRows);
  const offset = Number(query.offset) || 0;
  const limit = Number(query.limit) || processed.length;
  return {
    results: processed.slice(offset, offset + limit),
    total: processed.length,
    offset,
    limit,
  };
}

type SourceAnswer<T> = { results: T[]; total: number };

/** A source read some callers wait on, and what cancels it. */
interface SharedRead<T> {
  answer: Promise<SourceAnswer<T>>;
  controller: AbortController;
  /** The callers still waiting on it. */
  waiting: number;
}

/**
 * The key of one read of a source: its URL and the query sent, whatever the
 * order its keys were built in.
 */
const sourceReadKey = (url: string, query: Query): string =>
  JSON.stringify([
    url,
    Object.entries(query).sort(([a], [b]) => a.localeCompare(b)),
  ]);

/**
 * Settles with `answer`, or rejects as soon as `signal` aborts, calling
 * `leave` once then.
 */
function awaitUnlessAborted<R>(
  answer: Promise<R>,
  signal: AbortSignal,
  leave: () => void,
): Promise<R> {
  return new Promise((resolve, reject) => {
    const abort = () => {
      leave();
      reject(signal.reason);
    };
    if (signal.aborted) return abort();
    signal.addEventListener("abort", abort, { once: true });
    answer
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", abort));
  });
}

/** A page with no rows: what a source shows while its URL is unresolved. */
function emptySourcePage<T>(query: Query): TableViewListResponse<T> {
  return {
    results: [],
    total: 0,
    offset: Number(query.offset) || 0,
    limit: Number(query.limit) || 0,
  };
}

function createTableSource<T extends Record<string, unknown>>(
  options: TableRowsOptions,
) {
  const { api, location, source, columns } = options;
  const periodScope = usePeriodScope(source?.periodScope);
  const isPeriodPending = computed(
    () => !!source?.periodScope && !periodScope.value,
  );

  const sourceUrl = computed(() => {
    if (!source) return undefined;
    const url = resolveUrlVariables(
      source.fetchUrl,
      options.route?.() ?? NO_ROUTE_VALUES,
    );
    return source.periodScope ? appendPeriodToUrl(url, periodScope.value) : url;
  });

  const sharedReads = new Map<string, SharedRead<T>>();
  const readSource = (
    url: string,
    query: Query,
    signal?: AbortSignal,
  ): Promise<SourceAnswer<T>> => {
    const key = sourceReadKey(url, query);
    let read = sharedReads.get(key);
    if (!read) {
      const controller = new AbortController();
      const answer = api<SourceAnswer<T>>(url, {
        query,
        signal: controller.signal,
      });
      const started: SharedRead<T> = { answer, controller, waiting: 0 };
      sharedReads.set(key, started);
      const forget = () => {
        if (sharedReads.get(key) === started) sharedReads.delete(key);
      };
      answer.then(forget, forget);
      read = started;
    }
    const joined = read;

    joined.waiting += 1;
    if (!signal) return joined.answer;
    return awaitUnlessAborted(joined.answer, signal, () => {
      joined.waiting -= 1;
      if (joined.waiting > 0) return;
      if (sharedReads.get(key) === joined) sharedReads.delete(key);
      joined.controller.abort(signal.reason);
    });
  };

  const listFromSource = async (
    sourceConfig: TableViewSourceConfig,
    query: Query,
    signal?: AbortSignal,
  ): Promise<TableViewListResponse<T> | null> => {
    if (isPeriodPending.value) return null;
    const url = sourceUrl.value;
    if (!url) return emptySourcePage(query);
    const { capabilities } = sourceConfig;
    const response = await readSource(
      url,
      sourceRouteQuery(query, capabilities),
      signal,
    );
    if (capabilities.paginate) {
      return {
        ...response,
        offset: Number(query.offset) || 0,
        limit: Number(query.limit) || 0,
      };
    }
    return processSourceRows(
      response.results,
      query,
      capabilities,
      columns,
      options.pinnedRows?.(),
    );
  };

  return { api, location, source, sourceUrl, isPeriodPending, listFromSource };
}

function withoutRepeatedRows<T extends Record<string, unknown>>(
  rows: T[],
  rowIdKey: string,
): T[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    const id = rowKeyOf(row, rowIdKey);
    if (id === undefined) return true;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

/**
 * The rows a controller lists for `query`. Its route caps `limit` (at its
 * `maxPage`, else 100) and answers the one it applied: the rows past the cap
 * are read in further requests, unless the first page came back short. A row
 * that moved from one read to the next while they ran is listed once.
 */
async function listController<T extends Record<string, unknown>>(
  { api, location, rowIdKey = DEFAULT_ROW_ID_KEY }: TableRowsOptions,
  query: Query,
  signal?: AbortSignal,
): Promise<TableViewListResponse<T>> {
  const read = (window: Query) =>
    api<TableViewListResponse<T>>(`${location}/list`, {
      query: { ...query, ...window },
      signal,
    });
  const first = await read({});
  const { limit: cap, total } = first;
  const offset = Number(query.offset) || 0;
  const limit = Number(query.limit) || 0;
  const wanted = Math.min(limit, total - offset);
  if (!(cap > 0) || cap >= wanted || first.results.length < cap) return first;
  const rest = await Promise.all(
    Array.from({ length: Math.ceil(wanted / cap) - 1 }, (_, index) => {
      const skipped = (index + 1) * cap;
      return read({
        offset: offset + skipped,
        limit: Math.min(cap, limit - skipped),
      });
    }),
  );
  const rows = [first, ...rest].flatMap((page) => page.results);
  return { ...first, results: withoutRepeatedRows(rows, rowIdKey), limit };
}

/**
 * Where a table view reads its rows: its data controller's routes, or the
 * route of a `TableView.fromSource` table — which answers `{ results, total }`
 * for the part of the query it handles. A route answering every row leaves
 * the rest to the browser; a route answering one page is taken as it is.
 *
 * A source's `{{params.X}}` and `{{query.X}}` tokens are filled from `route`;
 * while one has no value nothing is requested and the list is empty. A
 * source's `periodScope` adds the period of its selector to the URL, like a
 * chart's; until that selector registers, nothing is requested and the list
 * answers `null`, which the table draws as its skeleton. `sourceUrl` is the
 * URL requested, for the caller to list again when it changes. The rows
 * `pinnedRows` accepts lead each list answered.
 *
 * `listAsShown(query, span)` answers the rows `offset` and `limit` name as a
 * table reading `span` rows at a time shows them: the pinned rows lead each
 * such page, so the pages the query falls in are read whole and pinned one by
 * one. A source answering every row pins them all first, as `list` does.
 */
export function useTableRows<T extends Record<string, unknown>>(
  options: TableRowsOptions,
) {
  const { api, location, source, sourceUrl, isPeriodPending, listFromSource } =
    createTableSource<T>(options);

  const withPinnedRows = (
    page: TableViewListResponse<T> | null,
  ): TableViewListResponse<T> | null =>
    page && { ...page, results: pinRows(page.results, options.pinnedRows?.()) };

  const listAnswered = (
    query: Query,
    signal?: AbortSignal,
  ): Promise<TableViewListResponse<T> | null> =>
    source
      ? listFromSource(source, query, signal)
      : listController<T>(options, query, signal);

  const list = async (
    query: Query,
    signal?: AbortSignal,
  ): Promise<TableViewListResponse<T> | null> =>
    withPinnedRows(await listAnswered(query, signal));

  const listAsShown = async (
    query: Query,
    span: number,
  ): Promise<TableViewListResponse<T> | null> => {
    const pinnedRows = options.pinnedRows?.();
    const offset = Number(query.offset) || 0;
    const limit = Number(query.limit) || 0;
    const isWholeSource = !!source && !source.capabilities.paginate;
    if (!pinnedRows || span <= 0 || limit <= 0 || isWholeSource) {
      return list(query);
    }
    const start = Math.floor(offset / span) * span;
    const end = Math.ceil((offset + limit) / span) * span;
    const page = await listAnswered({
      ...query,
      offset: start,
      limit: end - start,
    });
    if (!page) return null;
    const shown = pinRowsBySpan(page.results, span, pinnedRows);
    const from = offset - start;
    return {
      ...page,
      results: shown.slice(from, from + limit),
      offset,
      limit,
    };
  };

  const countBatch = async (
    queries: TableCountQuery[],
    signal?: AbortSignal,
  ): Promise<Record<string, number>> => {
    if (!source) {
      const endpoint = `${location}/count/batch`;
      const counts = await Promise.all(
        packCountQueries(endpoint, queries).map((entries) =>
          api<Record<string, number>>(endpoint, {
            query: { query: entries },
            signal,
          }),
        ),
      );
      return Object.fromEntries(
        counts.flatMap((batch) => Object.entries(batch)),
      );
    }
    const totals = await Promise.all(
      queries.map(async ({ id, query }) => {
        const page = await listFromSource(
          source,
          { ...query, offset: 0, limit: 1 },
          signal,
        );
        return page ? [[id, page.total] as const] : [];
      }),
    );
    return Object.fromEntries(totals.flat());
  };

  const getSourceRow = (
    sourceConfig: TableViewSourceConfig,
    id: string,
  ): Promise<T | undefined> => {
    const url = resolveUrlVariables(
      sourceConfig.fetchRowUrl &&
        interpolateUrl(sourceConfig.fetchRowUrl, { id }),
      options.route?.() ?? NO_ROUTE_VALUES,
    );
    return url ? api<T>(url) : Promise.resolve(undefined);
  };

  const getRow = (id: string): Promise<T | undefined> =>
    source
      ? getSourceRow(source, id)
      : api<T>(`${location}/get`, { query: { id } });

  return {
    isSource: !!source,
    sourceUrl,
    isPeriodPending,
    list,
    listAsShown,
    countBatch,
    getRow,
  };
}
