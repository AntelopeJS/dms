import {
  Context,
  Controller,
  Get,
  HTTPResult,
  Post,
  type RequestContext,
} from "@antelopejs/interface-api";
import { AuthUser } from "@antelopejs/interface-dms/auth";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { PublishMessage } from "@antelopejs/interface-dms/realtime";

/** A request the demo API "served", listed by the request log table. */
export interface RequestLogEntry {
  _id: string;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  at: string;
}

const METHODS: readonly [string, ...string[]] = [
  "GET",
  "POST",
  "PUT",
  "DELETE",
];
const PATHS: readonly [string, ...string[]] = [
  "/api/orders",
  "/api/customers",
  "/api/invoices/42",
  "/api/health",
  "/api/search?q=shoes&page=2",
];
const STATUSES: readonly [number, ...number[]] = [
  200, 200, 200, 201, 204, 404, 500,
];
const ENTRY_COUNT = 120;
const MINUTE_MS = 60_000;
const METHOD_FILTER_KEY = "filter_method";
const BATCH_SIZE = 3;
const BACKGROUND_BATCH_DELAY_MS = 2_000;
const ROUTE_KEY = "route";
const HTTP_UNAVAILABLE = 503;
const JSON_TYPE = "application/json";

/** A route whose log fails to load, for the table's error empty state. */
export const BROKEN_ROUTE = "GET /api/broken";

/** Published once a background batch landed; the request log table follows it. */
export const REQUEST_LOG_TOPIC = "playground:request-log";
const REQUEST_LOG_BATCH_EVENT = "request-log.batch";

function buildEntry(sequence: number, at: Date): RequestLogEntry {
  return {
    _id: `req-${sequence}`,
    method: METHODS[sequence % METHODS.length],
    path: PATHS[(sequence * 7) % PATHS.length],
    status: STATUSES[(sequence * 5) % STATUSES.length],
    durationMs: 40 + ((sequence * 37) % 900),
    at: at.toISOString(),
  };
}

const LOG_START_MS = Date.now();
export const REQUEST_LOG_ENTRIES: RequestLogEntry[] = Array.from(
  { length: ENTRY_COUNT },
  (_, index) =>
    buildEntry(ENTRY_COUNT - index, new Date(LOG_START_MS - index * MINUTE_MS)),
);

function appendBatch(): void {
  const now = new Date();
  const batch = Array.from({ length: BATCH_SIZE }, (_, index) =>
    buildEntry(REQUEST_LOG_ENTRIES.length + BATCH_SIZE - index, now),
  );
  REQUEST_LOG_ENTRIES.unshift(...batch);
}

async function appendBatchAndPublish(): Promise<void> {
  appendBatch();
  await PublishMessage(REQUEST_LOG_TOPIC, REQUEST_LOG_BATCH_EVENT);
}

/**
 * The route behind the "Request log" table (`TableView.fromSource`): it
 * filters on the method itself (`filter_method=is:GET`) and answers every
 * matching row, the browser searching, sorting and paging them. It pages
 * only when sent `offset` and `limit`.
 */
export class RequestLogController extends Controller(
  "/api/playground/request-log",
) {
  @AuthUser()
  declare user: User;

  @Get("/")
  list(@Context() ctx: RequestContext) {
    const query = ctx.url.searchParams;
    const method = query.get(METHOD_FILTER_KEY)?.replace(/^is:/, "");
    const rows = method
      ? REQUEST_LOG_ENTRIES.filter((entry) => entry.method === method)
      : REQUEST_LOG_ENTRIES;
    const offset = Number(query.get("offset")) || 0;
    const limit = Number(query.get("limit")) || rows.length;
    return { results: rows.slice(offset, offset + limit), total: rows.length };
  }

  /**
   * Adds a batch of requests and says nothing: the page header button that
   * calls it refreshes the page's blocks, which reads the table again.
   */
  @Post("batch")
  importBatch() {
    appendBatch();
    return { ok: true };
  }

  /**
   * Adds a batch of requests a moment later, as a background job would, and
   * publishes on the topic the table follows.
   */
  @Post("batch/background")
  importBatchInBackground() {
    setTimeout(() => {
      appendBatchAndPublish().catch((error: unknown) => {
        console.warn("[playground] request log batch failed", error);
      });
    }, BACKGROUND_BATCH_DELAY_MS);
    return { ok: true };
  }

  /**
   * The requests of one route, `?route=GET /api/orders`: the "Requests of a
   * route" table names it with `{{query.route}}`, which the browser encodes.
   */
  @Get("/route")
  ofRoute(@Context() ctx: RequestContext) {
    const route = ctx.url.searchParams.get(ROUTE_KEY);
    if (route === BROKEN_ROUTE) {
      throw new HTTPResult(
        HTTP_UNAVAILABLE,
        JSON.stringify({ message: "The log store is unreachable" }),
        JSON_TYPE,
      );
    }
    const rows = REQUEST_LOG_ENTRIES.filter(
      (entry) => `${entry.method} ${entry.path}` === route,
    );
    return { results: rows, total: rows.length };
  }
}
