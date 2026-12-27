import type { RequestContext } from "@antelopejs/interface-api";
import { assert } from "@antelopejs/interface-api-util";

const MAX_BATCH_COUNT_QUERIES = 50;
const MAX_BATCH_COUNT_TARGET_BYTES = 8_192;
const HTTP_BAD_REQUEST = 400;
const HTTP_URI_TOO_LONG = 414;
const INVALID_COUNT_BATCH_QUERY =
  "$dms.refusals.table.invalid_count_batch_query";
const COUNT_QUERY_SEPARATOR = "?";

/** One entry of a batch count: its id and its list query string. */
interface BatchCountQuery {
  id: string;
  query: URLSearchParams;
}

function decodeCountId(id: string): string {
  try {
    return decodeURIComponent(id);
  } catch {
    assert(false, HTTP_BAD_REQUEST, INVALID_COUNT_BATCH_QUERY);
  }
}

/**
 * The entries of a batch count request, refused with 400 when one is malformed
 * or there are too many, and with 414 when they make the URI too long.
 *
 * @internal
 */
export function parseBatchCountQueries(
  ctx: RequestContext,
  values: string[],
): BatchCountQuery[] {
  assert(
    Buffer.byteLength(ctx.url.pathname + ctx.url.search, "utf8") <=
      MAX_BATCH_COUNT_TARGET_BYTES,
    HTTP_URI_TOO_LONG,
    "$dms.refusals.table.count_batch_uri_too_long",
  );
  assert(
    values.length <= MAX_BATCH_COUNT_QUERIES,
    HTTP_BAD_REQUEST,
    "$dms.refusals.table.too_many_count_batch_queries",
  );
  return values.map((value) => {
    const separator = value.indexOf(COUNT_QUERY_SEPARATOR);
    assert(separator >= 0, HTTP_BAD_REQUEST, INVALID_COUNT_BATCH_QUERY);
    return {
      id: decodeCountId(value.slice(0, separator)),
      query: new URLSearchParams(value.slice(separator + 1)),
    };
  });
}

/**
 * The request a batch count entry stands for: `ctx` with the entry's query.
 *
 * @internal
 */
export function buildBatchCountContext(
  ctx: RequestContext,
  query: BatchCountQuery["query"],
): RequestContext {
  const url = new URL(ctx.url);
  url.search = query.toString();
  return { ...ctx, url };
}
