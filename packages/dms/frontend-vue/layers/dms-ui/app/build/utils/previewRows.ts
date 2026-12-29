import type { JsonValue } from "../../../../dms-core/app/types/json";
import { isNumber, isString } from "../../../../dms-core/app/utils/type-check";
import { resolveNowTokens } from "../composables/table/utils/formatFilterValue";
import { isJsonObject, type JsonObject } from "./json";

/** The query key prefix of a column filter: `filter_<field>=<mode>:<value>`. */
const FILTER_PREFIX = "filter_";
const LIST_SEPARATOR = ",";
const ISO_DAY = /^\d{4}-\d{2}-\d{2}/;
/** A day with no time, as the date picker sends it. */
const WHOLE_DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The keys a row's id is read from, in order. */
const ROW_ID_KEYS = ["_id", "id"] as const;

/**
 * The row field a mockup table in archive mode reads a row's archived state
 * from: the member `@ArchiveField` decorates in the DMS docs and playground.
 */
const ARCHIVE_FIELD = "isArchived";

/**
 * One column filter of a list query, as a table sends it for a tab, a quick
 * filter, a column filter or a saved view. A table repeats the key once per
 * filter on a field, and a row must pass them all.
 */
export interface ColumnFilter {
  field: string;
  mode: string;
  value: string;
}

/** The list query a table sends its `fetchUrl`. */
export interface RowsQuery {
  offset: number;
  limit?: number;
  /** Trimmed and lower-cased. */
  search: string;
  sortKey?: string;
  sortDirection: "asc" | "desc";
  /** Set by a table in archive mode: which side of the archive toggle it lists. */
  showArchived?: boolean;
  /** The values of the sorted field, in the order its groups are listed in. */
  groupOrder?: GroupValue[];
  filters: ColumnFilter[];
}

/** A value a group order lists. */
type GroupValue = string | number | boolean;

function isGroupValue(value: unknown): value is GroupValue {
  return (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  );
}

/** One page of rows, as `TableView.fromSource` reads it. */
export interface RowsPage {
  results: JsonObject[];
  total: number;
}

/** Whether a cell passes a filter's value. */
type Test = (cell: JsonValue | undefined, value: string) => boolean;

function isScalar(
  cell: JsonValue | undefined,
): cell is string | number | boolean {
  return (
    typeof cell === "string" ||
    typeof cell === "number" ||
    typeof cell === "boolean"
  );
}

/** The values a cell holds, as text: its scalar, or each scalar entry of a list. */
function cellTexts(cell: JsonValue | undefined): string[] {
  if (Array.isArray(cell)) return cell.flatMap(cellTexts);
  return isScalar(cell) ? [String(cell)] : [];
}

function isNumeric(text: string): boolean {
  return text.trim() !== "" && Number.isFinite(Number(text));
}

/** Where `text` sits on a line: a number, or an ISO date as its epoch. */
function positionOf(text: string): number | undefined {
  const trimmed = text.trim();
  if (isNumeric(trimmed)) return Number(trimmed);
  if (!ISO_DAY.test(trimmed)) return undefined;
  const epoch = Date.parse(trimmed);
  return Number.isNaN(epoch) ? undefined : epoch;
}

/** The stretch of the line a filter's value names: a whole UTC day for a day with no time, as `DateType` reads it, else one position. */
function spanOf(value: string): { start: number; end: number } | undefined {
  const start = positionOf(value);
  if (start === undefined) return undefined;
  const isDay = WHOLE_DAY.test(value.trim());
  return { start, end: isDay ? start + DAY_MS - 1 : start };
}

function isOnDay(text: string, day: string): boolean {
  if (!WHOLE_DAY.test(day.trim()) || !ISO_DAY.test(text.trim())) return false;
  const span = spanOf(day);
  const here = positionOf(text);
  if (!span || here === undefined) return false;
  return here >= span.start && here <= span.end;
}

function sameValue(text: string, wanted: string): boolean {
  if (text === wanted || isOnDay(text, wanted)) return true;
  return (
    isNumeric(text) && isNumeric(wanted) && Number(text) === Number(wanted)
  );
}

/** Whether the cell, or one of its entries, equals the value or one of its comma-separated values. */
function isAny(cell: JsonValue | undefined, value: string): boolean {
  const wanted = [value, ...value.split(LIST_SEPARATOR)];
  return cellTexts(cell).some((text) =>
    wanted.some((candidate) => sameValue(text, candidate)),
  );
}

function containsText(cell: JsonValue | undefined, value: string): boolean {
  const needle = value.toLowerCase();
  return cellTexts(cell).some((text) => text.toLowerCase().includes(needle));
}

/** The positions of the cell's values on a line; a value off the line has none. */
function positionsOf(cell: JsonValue | undefined): number[] {
  return cellTexts(cell).flatMap((text) => {
    const position = positionOf(text);
    return position === undefined ? [] : [position];
  });
}

function ordered(
  accept: (here: number, bound: { start: number; end: number }) => boolean,
): Test {
  return (cell, value) => {
    const bound = spanOf(value);
    return (
      bound !== undefined &&
      positionsOf(cell).some((here) => accept(here, bound))
    );
  };
}

function isBetween(cell: JsonValue | undefined, value: string): boolean {
  const bounds = value.split(LIST_SEPARATOR).map(spanOf);
  const [low, high] = bounds;
  if (bounds.length !== 2 || low === undefined || high === undefined) {
    return false;
  }
  return positionsOf(cell).some(
    (here) => here >= low.start && here <= high.end,
  );
}

function isEmpty(cell: JsonValue | undefined): boolean {
  return (
    cell === undefined ||
    cell === null ||
    cell === "" ||
    (Array.isArray(cell) && cell.length === 0)
  );
}

/**
 * The compare modes a table sends, as the DMS registers them
 * (`DefaultDataCompareTypes`). `is` and `include` also read a quick filter's
 * comma-separated values as any of them, and a list cell matches when one of
 * its entries does.
 */
const MODES: ReadonlyMap<string, Test> = new Map<string, Test>([
  ["is", isAny],
  ["is_not", (cell, value) => !isAny(cell, value)],
  ["include", isAny],
  ["exclude", (cell, value) => !isAny(cell, value)],
  ["contains", containsText],
  ["not_contains", (cell, value) => !containsText(cell, value)],
  ["array_contains_string", containsText],
  ["greater_than", ordered((here, bound) => here > bound.end)],
  ["less_than", ordered((here, bound) => here < bound.start)],
  ["greater_than_or_equal_to", ordered((here, bound) => here >= bound.start)],
  ["less_than_or_equal_to", ordered((here, bound) => here <= bound.end)],
  ["is_between", isBetween],
  ["is_empty", isEmpty],
  ["is_not_empty", (cell) => !isEmpty(cell)],
]);

/**
 * The column filters of a list query, in the order they were sent. A filter
 * with no field, or of a mode no data controller has, is left out, so it
 * keeps every row. A `{{now±Nd}}` token of a value is the instant it names, as
 * the list route of a built page reads it.
 */
function parseColumnFilters(params: URLSearchParams): ColumnFilter[] {
  return [...params.entries()].flatMap(([key, raw]): ColumnFilter[] => {
    if (!key.startsWith(FILTER_PREFIX) || key === FILTER_PREFIX) return [];
    const separator = raw.indexOf(":");
    const mode = separator < 0 ? raw : raw.slice(0, separator);
    if (!MODES.has(mode)) return [];
    return [
      {
        field: key.slice(FILTER_PREFIX.length),
        mode,
        value: separator < 0 ? "" : resolveNowTokens(raw.slice(separator + 1)),
      },
    ];
  });
}

function passesFilters(
  row: JsonObject,
  filters: readonly ColumnFilter[],
): boolean {
  return filters.every(({ field, mode, value }) => {
    const cell = Object.hasOwn(row, field) ? row[field] : undefined;
    return MODES.get(mode)?.(cell, value) ?? true;
  });
}

/** `raw` as a whole number of at least `min`, or undefined when it is none. */
function integerAtLeast(raw: string | null, min: number): number | undefined {
  if (raw === null) return undefined;
  const value = Number(raw);
  return Number.isInteger(value) && value >= min ? value : undefined;
}

/** Reads a list query; a malformed parameter falls back to its default. */
export function parseRowsQuery(params: URLSearchParams): RowsQuery {
  const showArchived = params.get("showArchived");
  const query: RowsQuery = {
    offset: integerAtLeast(params.get("offset"), 0) ?? 0,
    search: (params.get("search") ?? "").trim().toLowerCase(),
    sortDirection: params.get("sortDirection") === "desc" ? "desc" : "asc",
    filters: parseColumnFilters(params),
  };
  const limit = integerAtLeast(params.get("limit"), 1);
  if (limit !== undefined) query.limit = limit;
  const sortKey = params.get("sortKey");
  if (sortKey !== null) query.sortKey = sortKey;
  if (showArchived === "true" || showArchived === "false") {
    query.showArchived = showArchived === "true";
  }
  const groupOrder = readGroupOrder(params.get("groupOrder"));
  if (groupOrder) query.groupOrder = groupOrder;
  return query;
}

/** The most values a group order lists: the list route reads one group at a time. */
const MAX_GROUP_ORDER_VALUES = 50;

/** A list query's `groupOrder`, or undefined when it is no JSON list of 1 to {@link MAX_GROUP_ORDER_VALUES} scalars. */
function readGroupOrder(raw: string | null): GroupValue[] | undefined {
  if (raw === null) return undefined;
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) &&
      parsed.length >= 1 &&
      parsed.length <= MAX_GROUP_ORDER_VALUES &&
      parsed.every(isGroupValue)
      ? parsed
      : undefined;
  } catch {
    return undefined;
  }
}

/** The rows of a fixture, or undefined when it is not an array of objects. */
export function parseRows(fixture: JsonValue): JsonObject[] | undefined {
  return Array.isArray(fixture) && fixture.every(isJsonObject)
    ? fixture
    : undefined;
}

/** The id of `row` read at `key` when given, else its `_id`, else its `id`, as text. */
function rowIdAt(row: JsonObject, key?: string): string | undefined {
  for (const field of key === undefined ? ROW_ID_KEYS : [key]) {
    const value = Object.hasOwn(row, field) ? row[field] : undefined;
    if (isString(value) || isNumber(value)) return String(value);
  }
  return undefined;
}

/** The row of `rows` whose id is `id`, read at `key` when given. */
export function findRow(
  rows: readonly JsonObject[],
  id: string,
  key?: string,
): JsonObject | undefined {
  return rows.find((row) => rowIdAt(row, key) === id);
}

/** How many of `count` rows a fixture without an archive field gives as archived: a quarter, at least one, never all. */
function archivedCount(count: number): number {
  return Math.min(Math.ceil(count / 4), count - 1);
}

/**
 * The rows with their archived state at {@link ARCHIVE_FIELD}: as written when
 * a row writes it, else made up, the last quarter of the rows archived, so a
 * table in archive mode has rows on both sides of its toggle.
 */
function withArchiveField(rows: JsonObject[]): JsonObject[] {
  if (rows.some((row) => Object.hasOwn(row, ARCHIVE_FIELD))) return rows;
  const firstArchived = rows.length - archivedCount(rows.length);
  return rows.map((row, index) => ({
    ...row,
    [ARCHIVE_FIELD]: index >= firstArchived,
  }));
}

/** The rows on one side of the archive toggle: the archived ones, or the others. */
function archiveSide(rows: JsonObject[], archived: boolean): JsonObject[] {
  return withArchiveField(rows).filter(
    (row) => (row[ARCHIVE_FIELD] === true) === archived,
  );
}

/**
 * Where a value sorts: numbers, and text that reads as one, by value; other
 * text as people read it; anything else by its JSON text. Each class sorts
 * before the next, so the order is total over mixed values.
 */
type SortKey =
  | { rank: 0; value: number }
  | { rank: 1; text: string }
  | { rank: 2; text: string };

function sortKeyOf(value: JsonValue): SortKey {
  if (isNumber(value)) return { rank: 0, value };
  if (!isString(value)) return { rank: 2, text: JSON.stringify(value) };
  const numeric = Number(value);
  return value.trim() !== "" && Number.isFinite(numeric)
    ? { rank: 0, value: numeric }
    : { rank: 1, text: value };
}

const TEXT_ORDER = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

function compareValues(left: JsonValue, right: JsonValue): number {
  const a = sortKeyOf(left);
  const b = sortKeyOf(right);
  if (a.rank !== b.rank) return a.rank - b.rank;
  if (a.rank === 0 && b.rank === 0) return a.value - b.value;
  if (a.rank !== 0 && b.rank !== 0) return TEXT_ORDER.compare(a.text, b.text);
  return 0;
}

/** Sorts in `direction`, rows missing the value last either way. */
function compareRows(
  left: JsonValue | undefined,
  right: JsonValue | undefined,
  direction: number,
): number {
  const leftMissing = left === undefined || left === null;
  const rightMissing = right === undefined || right === null;
  if (leftMissing || rightMissing) {
    return Number(leftMissing) - Number(rightMissing);
  }
  return compareValues(left, right) * direction;
}

/**
 * Where a value's group stands in a list query's `groupOrder`, reversed on a
 * descending sort; a value it leaves out, or none, after every listed one.
 */
function groupRank(
  order: RowsQuery["groupOrder"],
  direction: number,
): (value: JsonValue | undefined) => number {
  if (!order) return () => 0;
  const listed = direction < 0 ? [...order].reverse() : order;
  return (value) => {
    const rank = listed.findIndex((entry) => entry === value);
    return rank < 0 ? listed.length : rank;
  };
}

/**
 * Filters, searches, sorts and pages `rows` as the list query asks. A table in
 * archive mode sends `showArchived`: it lists the archived rows, or the others,
 * each row carrying its archived state.
 */
export function listRows(rows: JsonObject[], query: RowsQuery): RowsPage {
  const sided =
    query.showArchived === undefined
      ? rows
      : archiveSide(rows, query.showArchived);
  const found = sided.filter(
    (row) =>
      passesFilters(row, query.filters) &&
      (!query.search ||
        Object.values(row).some(
          (value) =>
            isScalar(value) &&
            String(value).toLowerCase().includes(query.search),
        )),
  );
  const { sortKey, groupOrder } = query;
  if (sortKey) {
    const direction = query.sortDirection === "desc" ? -1 : 1;
    const valueOf = (row: JsonObject) =>
      Object.hasOwn(row, sortKey) ? row[sortKey] : undefined;
    const groupOf = groupRank(groupOrder, direction);
    found.sort(
      (a, b) =>
        groupOf(valueOf(a)) - groupOf(valueOf(b)) ||
        compareRows(valueOf(a), valueOf(b), direction),
    );
  }
  const end =
    query.limit === undefined ? undefined : query.offset + query.limit;
  return { results: found.slice(query.offset, end), total: found.length };
}
