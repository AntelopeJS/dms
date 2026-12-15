import type { JsonValue } from "../../../../dms-core/app/types/json";
import type {
  LocalFetchAnswer,
  LocalFetchAnswerer,
  LocalFetchRequest,
} from "../../../../dms-core/app/utils/localFetchAnswers";
import { isNumber } from "../../../../dms-core/app/utils/type-check";
import { HTTP_NOT_FOUND } from "../../../../dms-core/app/utils/http-status";
import { isJsonValue, isObjectValue, type JsonObject } from "./json";
import { isRecord } from "./recordGuards";
import { findRow, listRows, parseRows, parseRowsQuery } from "./previewRows";

/**
 * The fixtures one page reads, keyed by the fixture route its tree names,
 * `/api/mockup/<name>[/tenants/<tenant>]/pages/<page>/fixtures/<key>`: what
 * the viewer posts with a `render` so the frame answers its blocks' reads
 * with no request.
 */
export type PreviewFixtureBatch = Record<string, JsonValue>;

/** Whether `value` is a {@link PreviewFixtureBatch}: an object whose every value is JSON. */
export function isPreviewFixtureBatch(
  value: Parameters<typeof isRecord>[0],
): value is PreviewFixtureBatch {
  return isRecord(value) && Object.values(value).every(isJsonValue);
}

/**
 * The keys of a batch the frame answers from: the fixture routes of one of
 * the mockup's pages, `/api/mockup/<name>/.../fixtures/<key>`. The page the
 * batch comes from is trusted to name what it reads, and not to name any
 * other route of the API for its blocks to read from.
 */
const FIXTURE_ROUTE = /^\/api\/mockup\/[^/]+\/(?:[^/]+\/)*fixtures\/[^/]+$/;

const ROWS_NOT_FOUND = "$dms.refusals.mockup.rows_not_found";
const ROW_NOT_FOUND = "$dms.refusals.mockup.row_not_found";

/** What a read of a fixture asks for, by the route's suffix after the fixture's own. */
type Read = "fixture" | "rows" | "record" | "first" | "summary";

/** The suffixes a fixture's routes carry after its own, longest first. */
const SUFFIXES: ReadonlyArray<readonly [string, Read]> = [
  ["/rows/summary", "summary"],
  ["/rows/list", "rows"],
  ["/rows/get", "record"],
  ["/rows", "rows"],
  ["/record", "record"],
  ["/first", "first"],
];

const notFound = (message: string): LocalFetchAnswer => ({
  status: HTTP_NOT_FOUND,
  message,
});

/** `value` as a copy no block can write back into the batch through. */
function copyOf<T extends JsonValue>(value: T): T {
  return structuredClone(value);
}

/** Whether two JSON values are the same data. */
function isSameJson(left: JsonValue, right: JsonValue): boolean {
  if (left === right) return true;
  if (Array.isArray(left) || Array.isArray(right)) {
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((entry, index) => isSameJson(entry, right[index]))
    );
  }
  if (!isObjectValue(left) || !isObjectValue(right)) return false;
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every(
      (key) => Object.hasOwn(right, key) && isSameJson(left[key], right[key]),
    )
  );
}

/** The fixture of the batch a path names, and what the path reads of it. */
function readOf(
  batch: ReadonlyMap<string, JsonValue>,
  path: string,
): { fixture: JsonValue; read: Read } | undefined {
  const own = batch.get(path);
  if (own !== undefined) return { fixture: own, read: "fixture" };
  for (const [suffix, read] of SUFFIXES) {
    if (!path.endsWith(suffix)) continue;
    const fixture = batch.get(path.slice(0, -suffix.length));
    if (fixture !== undefined) return { fixture, read };
  }
  return undefined;
}

/**
 * The figures of a table's footer, each asked by an id that names its
 * operation, `count` or `sum:<field>`: computed over every row the query
 * lists, not only the page shown.
 */
function answerSummary(
  rows: JsonObject[],
  query: LocalFetchRequest["query"],
): LocalFetchAnswer {
  const { limit: _limit, ...listing } = parseRowsQuery(query);
  const { results } = listRows(rows, { ...listing, offset: 0 });
  const figures: Record<string, number> = {};
  for (const id of query.getAll("ids")) {
    const [op, field] = id.split(":");
    if (op === "count") figures[id] = results.length;
    else if (op === "sum" && field !== undefined) {
      figures[id] = results.reduce((total, row) => {
        const value = Object.hasOwn(row, field) ? row[field] : undefined;
        return total + (isNumber(value) ? value : 0);
      }, 0);
    }
  }
  return { data: figures };
}

/**
 * The rows a relation's read names with `?ids=`, matched at `?idKey=` when it
 * is sent, else at the row's id; every row when it names none.
 */
function rowsOfIds(
  rows: JsonObject[],
  query: LocalFetchRequest["query"],
): JsonObject[] {
  const ids = query.getAll("ids");
  if (ids.length === 0) return rows;
  const key = query.get("idKey") ?? undefined;
  return rows.filter((row) => ids.some((id) => findRow([row], id, key)));
}

/** The answer of a read of `fixture` that lists rows or names one. */
function answerRows(
  fixture: JsonValue,
  read: Exclude<Read, "fixture">,
  query: LocalFetchRequest["query"],
): LocalFetchAnswer {
  const rows = parseRows(fixture);
  if (!rows) return notFound(ROWS_NOT_FOUND);
  if (read === "first") return { data: copyOf(rows.at(0) ?? {}) };
  if (read === "summary") return answerSummary(rows, query);
  if (read === "rows") {
    const { results, total } = listRows(
      rowsOfIds(rows, query),
      parseRowsQuery(query),
    );
    return { data: copyOf({ results, total }) };
  }
  const id = query.get("id");
  const row =
    id === null ? undefined : findRow(rows, id, query.get("key") ?? undefined);
  return row ? { data: copyOf(row) } : notFound(ROW_NOT_FOUND);
}

/**
 * The fixtures a preview frame answers from, and how it answers. A GET whose
 * path is under an entry of the batch is answered from it, with no request:
 * the fixture itself, its rows (a page of them, as a table asks), one row as
 * a record, and the row a details view reads. A GET under a withheld fixture
 * is never answered, so its block stays loading. Any other request goes to the
 * network.
 */
export interface PreviewFixtureAnswers {
  /**
   * Makes `batch` the fixtures answered from, the entries under the mockup's
   * fixture routes alone: any other key is ignored. A read under a key of
   * `withheld`, filtered the same, is held pending, answered never.
   *
   * @returns Whether an entry was added, removed or changed
   */
  replace: (
    batch: PreviewFixtureBatch,
    withheld?: PreviewFixtureBatch,
  ) => boolean;
  /** The answerer to install on `$authFetch`. */
  answer: LocalFetchAnswerer;
}

/** The entries of `batch` under a fixture route. */
function routesOf(batch: PreviewFixtureBatch): Map<string, JsonValue> {
  return new Map(
    Object.entries(batch).filter(([route]) => FIXTURE_ROUTE.test(route)),
  );
}

export function createPreviewFixtureAnswers(): PreviewFixtureAnswers {
  let held = new Map<string, JsonValue>();
  let withheld = new Map<string, JsonValue>();
  return {
    replace(batch, pending = {}) {
      const next = routesOf(batch);
      const nextWithheld = routesOf(pending);
      const isChanged =
        next.size !== held.size ||
        nextWithheld.size !== withheld.size ||
        [...nextWithheld.keys()].some((route) => !withheld.has(route)) ||
        [...next].some(([key, value]) => {
          const before = held.get(key);
          return before === undefined || !isSameJson(before, value);
        });
      held = next;
      withheld = nextWithheld;
      return isChanged;
    },
    answer({ path, query }) {
      const found = readOf(held, path);
      if (!found)
        return readOf(withheld, path) ? { isPending: true } : undefined;
      return found.read === "fixture"
        ? { data: copyOf(found.fixture) }
        : answerRows(found.fixture, found.read, query);
    },
  };
}
