import { isBoolean, isNumber, isString } from "#dms-core/app/utils/type-check";
import type {
  KanbanConfig,
  TableViewDisplayConfig,
  TableViewGroupBy,
  TableViewGroupedConfig,
} from "../../../../composables/table-view/types/config";

type DisplayOptions = TableViewDisplayConfig["options"];

const GROUP_BY_VALUES: readonly TableViewGroupBy[] = ["value", "day", "week"];

const isOptionalOf = <T>(
  value: unknown,
  isType: (candidate: unknown) => candidate is T,
): value is T | undefined => value === undefined || isType(value);

const isGroupBy = (value: unknown): value is TableViewGroupBy => {
  const groupBys: readonly unknown[] = GROUP_BY_VALUES;
  return groupBys.includes(value);
};

export const isGroupValue = (
  value: unknown,
): value is string | number | boolean =>
  isString(value) || isNumber(value) || isBoolean(value);

/** `"items"`, or a list of the values a group holds. */
const isGroupOrder = (
  value: unknown,
): value is NonNullable<TableViewGroupedConfig["order"]> =>
  value === "items" || (Array.isArray(value) && value.every(isGroupValue));

/** Whether the config declares the `kanban` display's options whole. */
export const isKanbanConfig = (
  options: DisplayOptions,
): options is NonNullable<DisplayOptions> & KanbanConfig =>
  !!options &&
  isString(options.groupByField) &&
  isOptionalOf(options.draggable, isBoolean) &&
  isOptionalOf(options.columnMaxHeight, isString);

/** Whether the config declares the `grouped` display's options whole. */
export const isGroupedConfig = (
  options: DisplayOptions,
): options is NonNullable<DisplayOptions> & TableViewGroupedConfig =>
  !!options &&
  isString(options.groupByField) &&
  isOptionalOf(options.by, isGroupBy) &&
  isOptionalOf(options.order, isGroupOrder) &&
  isOptionalOf(options.collapsible, isBoolean) &&
  isOptionalOf(options.count, isBoolean) &&
  isOptionalOf(options.pinned, isBoolean) &&
  isOptionalOf(options.pinnedLabel, isString);
