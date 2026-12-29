import { get } from "@nuxt/ui/runtime/utils/index.js";
import type { ColumnSort, SortingState } from "@tanstack/vue-table";
import {
  regionalDateTimeFormat,
  regionalDayKey,
  regionalDayNumber,
  regionalWeekStart,
} from "#dms-core/app/utils/regional";
import { nameCalendarDay } from "../../../components/activity-feed/activityFeedDays";
import { isEligibleKanbanColumn } from "../../../../composables/table-view/kanban";
import type {
  TableViewColumn,
  TableViewGroupBy,
  TableViewGroupedConfig,
} from "../../../../composables/table-view/types";
import type { TableFilter } from "../../../components/table/TableRoot.vue";
import { compareValues } from "./compareValues";
import type { RowActionRule } from "#dms-core/app/types/row-action";
import { dayTimeZone } from "../../data-types/cellHelpers";
import { evaluateRowActionRule } from "#dms-core/app/utils/row-action-rule-evaluator";
import { isGroupValue } from "./displayOptions";
import { sortValueKind } from "./sortableColumns";
import { isNumber, isObject, isString } from "#dms-core/app/utils/type-check";
import type { DataTypeFormatter } from "#dms-core/app/composables/data-types/useDataType";

/** Key of the group of rows without a value. */
export const NO_GROUP_KEY = "";

/**
 * Key of the group of pinned rows (`grouped.pinned`): no value's key, since
 * a value's key is its text and no text holds a NUL character.
 */
export const PINNED_GROUP_KEY = "\u0000pinned";

const DAY_MS = 24 * 60 * 60 * 1000;
const DAYS_PER_WEEK = 7;

const EPOCH_WEEKDAY = 4;
const DAY_KEY_LENGTH = 10;

const toDate = (value: Parameters<DataTypeFormatter>[0]): Date | undefined => {
  if (!isString(value) && !isNumber(value) && !(value instanceof Date)) {
    return undefined;
  }
  if (value === "") return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
};

const dayKeyOfNumber = (dayNumber: number): string =>
  new Date(dayNumber * DAY_MS).toISOString().slice(0, DAY_KEY_LENGTH);

/** The first day of the week `dayNumber` falls in, as a day number. */
function weekStartDay(dayNumber: number, weekStart: number): number {
  const daysSinceStart =
    (dayNumber + EPOCH_WEEKDAY - weekStart) % DAYS_PER_WEEK;
  return dayNumber - ((daysSinceStart + DAYS_PER_WEEK) % DAYS_PER_WEEK);
}

function valueKey(value: Parameters<DataTypeFormatter>[0]): string {
  if (value === null || value === undefined) return NO_GROUP_KEY;
  if (Array.isArray(value)) return value.map(valueKey).join(",");
  if (isObject(value)) {
    const id = value._id;
    return id === undefined ? JSON.stringify(value) : String(id);
  }
  return String(value);
}

type GroupKeyReader = (
  value: Parameters<DataTypeFormatter>[0],
  locale: string,
  zone: Parameters<typeof regionalDayNumber>[1],
) => string;

const GROUP_KEY_READERS: Record<TableViewGroupBy, GroupKeyReader> = {
  value: (value) => valueKey(value),
  day: (value, _locale, zone) => {
    const date = toDate(value);
    return date ? dayKeyOfNumber(regionalDayNumber(date, zone)) : NO_GROUP_KEY;
  },
  week: (value, locale, zone) => {
    const date = toDate(value);
    if (!date) return NO_GROUP_KEY;
    const start = weekStartDay(
      regionalDayNumber(date, zone),
      regionalWeekStart(locale),
    );
    return dayKeyOfNumber(start);
  },
};

/**
 * The grouped options, and the time zone the days of the grouped column are
 * read in when it is not the reader's: a column of days with no time.
 */
export interface GroupedReading extends TableViewGroupedConfig {
  timeZone?: string;
}

/**
 * The group a row's value files it under: the value itself (a relation by
 * its id), or the calendar day or week (`YYYY-MM-DD` of its first day) a date
 * falls on in `timeZone`, the reader's when unset.
 */
export function rowGroupKey(
  value: Parameters<DataTypeFormatter>[0],
  by: TableViewGroupBy,
  locale: string,
  timeZone?: string,
): string {
  if (!Object.hasOwn(GROUP_KEY_READERS, by)) return NO_GROUP_KEY;
  return GROUP_KEY_READERS[by](
    value,
    locale,
    timeZone ? { timeZone } : undefined,
  );
}

/**
 * The group a row of the grouped display falls in: the pinned group when
 * `pinnedRows` is given and accepts the row, else its value's.
 */
export function groupedRowKey(
  row: NonNullable<Parameters<typeof get>[0]>,
  grouped: GroupedReading,
  locale: string,
  pinnedRows?: RowActionRule,
): string {
  if (pinnedRows && evaluateRowActionRule(pinnedRows, row)) {
    return PINNED_GROUP_KEY;
  }
  return rowGroupKey(
    get(row, grouped.groupByField),
    grouped.by ?? "value",
    locale,
    grouped.timeZone,
  );
}

/** Texts a date group heading reads. */
export interface DateGroupLabels {
  today: string;
  yesterday: string;
  /** "Week of {date}". */
  weekOf: (date: string) => string;
}

/** A moment of the day `key` names, in the reader's time zone. */
const keyDate = (key: string): Date => {
  const noon = new Date(`${key}T12:00:00Z`);
  return regionalDayKey(noon) === key ? noon : new Date(`${key}T00:00:00Z`);
};

/** Heading of a day or week group: "Today · Sep 29", "Week of Sep 22". */
export function dateGroupLabel(
  key: string,
  by: Exclude<TableViewGroupBy, "value">,
  locale: string,
  labels: DateGroupLabels,
  now: Date = new Date(),
): string {
  const date = keyDate(key);
  if (by === "week") {
    return labels.weekOf(
      regionalDateTimeFormat(locale, { month: "short", day: "numeric" }).format(
        date,
      ),
    );
  }
  const day = nameCalendarDay(date, now, locale, labels);
  return day.date ? `${day.name} · ${day.date}` : (day.name ?? key);
}

/**
 * The filter that lists a group's rows, for its count: the value itself, or
 * the group's days. Days are compared on calendar dates, as the date filter
 * does.
 */
export function groupFilter(
  accessorKey: string,
  key: string,
  by: TableViewGroupBy,
): TableFilter | undefined {
  if (key === NO_GROUP_KEY) return undefined;
  if (by === "value") return { accessorKey, mode: "is", value: key };
  const firstDay = Date.parse(`${key}T00:00:00Z`) / DAY_MS;
  const lastDay = by === "week" ? firstDay + DAYS_PER_WEEK - 1 : firstDay;
  return {
    accessorKey,
    mode: "is_between",
    value: `${key},${dayKeyOfNumber(lastDay)}`,
  };
}

/**
 * The sort the grouped display lists by, so a group's rows follow each other:
 * on its column, in the direction the user picked on it, else the newest
 * dates or the first values first.
 */
export function groupedSorting(
  sorting: SortingState,
  grouped: TableViewGroupedConfig,
): SortingState {
  const { groupByField, by = "value" } = grouped;
  const own = sorting.find((entry) => entry.id === groupByField);
  return [{ id: groupByField, desc: own ? !!own.desc : by !== "value" }];
}

/**
 * The sort a group's rows follow on the grouped display. The list route sorts
 * on one field, the grouped column, so the sort picked on another column —
 * by the user or a view, or the hand order of a `reorder` table — orders each
 * group's rows in the browser instead, over the page listed.
 */
export function withinGroupSort(
  picked: SortingState,
  grouped: TableViewGroupedConfig,
): ColumnSort | undefined {
  return picked.find((entry) => entry.id !== grouped.groupByField);
}

/** What decides the order a table view lists its rows in. */
export interface TableSortingInput {
  /** The order field of a hand-ordered table (`reorder`). */
  reorderField?: string;
  /** The grouped options, while the grouped display shows. */
  grouped?: TableViewGroupedConfig;
  /** The display shown offers the sort picker. */
  canSort: boolean;
  /** The sort the user picked or a view opened with. */
  sorting: SortingState;
  /** The table's default sort. */
  defaultSorting: SortingState;
}

/**
 * The order the rows are wanted in: the hand order of a `reorder` table,
 * else the picked sort. The grouped display hides the sort picker but keeps
 * the sort a view opened it with: it orders the rows of each group.
 */
export function pickedTableSorting(input: TableSortingInput): SortingState {
  if (input.reorderField) return [{ id: input.reorderField, desc: false }];
  return input.canSort || input.grouped ? input.sorting : input.defaultSorting;
}

/**
 * The sort the list route is asked for (the route sorts on one field): on the
 * grouped display, the grouped column, so that a group's rows follow each
 * other — the picked order then sorts each group, see
 * {@link orderGroupedRows}; else the picked order.
 */
export function listTableSorting(input: TableSortingInput): SortingState {
  const picked = pickedTableSorting(input);
  if (input.grouped) return groupedSorting(picked, input.grouped);
  return picked;
}

/**
 * The rows of a page listed on the grouped column, each group's rows in the
 * order `picked` gives them (see {@link withinGroupSort}). The groups keep
 * the order the list gave them; rows the sort cannot tell apart keep theirs.
 * With `pinnedRows`, the rows it accepts form one group.
 */
export function orderGroupedRows<
  T extends NonNullable<Parameters<typeof get>[0]>,
>(
  rows: T[],
  grouped: GroupedReading,
  picked: SortingState,
  locale: string,
  pinnedRows?: RowActionRule,
): T[] {
  const sort = withinGroupSort(picked, grouped);
  if (!sort) return rows;
  const groupOf = new Map<string, number>();
  const entries = rows.map((row, index) => {
    const key = groupedRowKey(row, grouped, locale, pinnedRows);
    let group = groupOf.get(key);
    if (group === undefined) {
      group = groupOf.size;
      groupOf.set(key, group);
    }
    return { row, index, group };
  });
  const direction = sort.desc ? -1 : 1;
  const valueOf = (row: T): Parameters<typeof compareValues>[0] =>
    get(row, sort.id);
  return entries
    .sort(
      (a, b) =>
        a.group - b.group ||
        direction * compareValues(valueOf(a.row), valueOf(b.row)) ||
        a.index - b.index,
    )
    .map((entry) => entry.row);
}

/** How a date column picked in the options menu is cut, unless configured. */
const DEFAULT_DATE_GROUP_BY: TableViewGroupBy = "day";

const isDateColumn = (column: TableViewColumn): boolean =>
  sortValueKind(column.type.id) === "date";

/**
 * A column the user may group the rows by from the options menu: one holding
 * a few known values, as a kanban board's columns do, or a date.
 */
export const isGroupableColumn = (column: TableViewColumn): boolean =>
  isEligibleKanbanColumn(column) || isDateColumn(column);

/**
 * The grouped options once the user picked `field`: the configured ones on
 * the configured column; on another date, the configured day or week cut
 * (by day when the configured column groups by value); else by value. A
 * listed `order` names the configured column's values, so another column
 * keeps only `"items"`, its own badge's order.
 */
export function groupedOptionsFor(
  grouped: TableViewGroupedConfig,
  field: string,
  columns: TableViewColumn[],
): GroupedReading {
  const column = columns.find((candidate) => candidate.accessorKey === field);
  const zone = dayTimeZone(column?.type.inputComponent?.options);
  if (field === grouped.groupByField) {
    return zone.timeZone ? { ...grouped, ...zone } : grouped;
  }
  const order = grouped.order === "items" ? grouped.order : undefined;
  if (!column || !isDateColumn(column)) {
    return { ...grouped, groupByField: field, by: "value", order };
  }
  const by =
    grouped.by && grouped.by !== "value" ? grouped.by : DEFAULT_DATE_GROUP_BY;
  return { ...grouped, groupByField: field, by, order: undefined, ...zone };
}

/** The most values the list route takes in a `groupOrder`: it reads one group at a time. */
const MAX_GROUP_ORDER_VALUES = 50;

/**
 * The values the list route lists the groups of in order (`groupOrder`):
 * the `order` given, or with `"items"` the values of the grouped column's
 * select, as the kanban's columns follow them. None on a cut by day or week,
 * nor on a column with no select items. Of a select with more items than the
 * route takes, those the list opens on: the route lists the other groups after
 * them, by stored value.
 */
export function groupValueOrder(
  grouped: TableViewGroupedConfig,
  columns: TableViewColumn[],
  descending = false,
): (string | number | boolean)[] | undefined {
  const { order, by = "value", groupByField } = grouped;
  if (!order || by !== "value") return undefined;
  if (order !== "items") return order.length > 0 ? order : undefined;
  const column = columns.find(
    (candidate) => candidate.accessorKey === groupByField,
  );
  const items = column?.type.id === "select" ? selectItems(column) : [];
  if (items.length === 0) return undefined;
  return descending
    ? items.slice(-MAX_GROUP_ORDER_VALUES)
    : items.slice(0, MAX_GROUP_ORDER_VALUES);
}

function selectItems(column: TableViewColumn): (string | number | boolean)[] {
  const options = column.type.inputComponent?.options;
  const items: unknown = options?.multiple ? undefined : options?.items;
  if (!Array.isArray(items)) return [];
  return items
    .map((item: unknown) => (isObject(item) ? item.value : undefined))
    .filter(isGroupValue);
}

/** The rows of one group, under its key. */
export interface RowGroup<T> {
  key: string;
  rows: [T, ...T[]];
}

/**
 * The rows filed under their group, each group once, in the order its first
 * row comes. The list is sorted on the grouped column, but rows listed in
 * another order — the previous sort, still shown while the grouped one loads
 * — must not open a group twice: two headers under one key.
 */
export function groupRows<T>(
  rows: readonly T[],
  keyOf: (row: T) => string,
): RowGroup<T>[] {
  const groups = new Map<string, RowGroup<T>["rows"]>();
  for (const row of rows) {
    const key = keyOf(row);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return [...groups].map(([key, grouped]) => ({ key, rows: grouped }));
}
