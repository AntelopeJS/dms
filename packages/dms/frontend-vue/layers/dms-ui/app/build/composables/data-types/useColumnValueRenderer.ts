import { h, type VNodeChild } from "vue";
import { get } from "@nuxt/ui/runtime/utils/index.js";
import type {
  DataType,
  DataTypeFormatter,
} from "#dms-core/app/composables/data-types/useDataType";
import { useDefaultCurrency } from "#dms-core/app/composables/useDefaultCurrency";
import {
  amountInMajorUnit,
  currencyCodeOf,
  moneyUnitOf,
} from "#dms-core/app/utils/money";
import { isNumber, isString } from "#dms-core/app/utils/type-check";
import { childOf } from "./cellHelpers";

/**
 * A data type a column borrows for its cells only: the column keeps its own
 * type for forms, filters and validation, and renders through the formatter
 * registered under `type` with `options`.
 */
export interface ColumnDisplay {
  type: string;
  options?: NonNullable<Parameters<DataTypeFormatter>[3]>;
}

interface ResolvedColumnRenderer {
  typeId: string | undefined;
  options: ColumnDisplay["options"];
}

/** What a column must carry for its values to be rendered. */
export interface RenderableColumn {
  id?: string;
  accessorKey?: PropertyKey;
  type?: DataTypeConfig;
  display?: ColumnDisplay;
}

export const NUMERIC_TYPE_IDS = new Set(["number", "price", "percentage"]);
const DATE_TYPE_IDS = new Set(["date"]);
const NUMERIC_CELL_CLASS =
  "block text-right font-label tabular-nums text-highlighted";
const DETAIL_NUMERIC_CELL_CLASS = "block text-right font-data tabular-nums";
const NUMERIC_EMPTY_CELL_CLASS = "block text-right text-dimmed";
const DATE_CELL_CLASS = "font-label text-xs text-muted tabular-nums";
/** What an empty grid cell reads, unless its column names a `fallback`. */
export const DEFAULT_FALLBACK = "-";
/** What an empty value reads where a record is read (the detail surface). */
export const DETAIL_FALLBACK = "—";

/**
 * Where a value is drawn: a grid cell gets the `cell` formatter first, a place
 * that shows the whole value gets the `full` one.
 */
export type ColumnValueSurface = "cell" | "detail" | "full";

function formatterFor(
  formatter: DataType["formatter"],
  surface: ColumnValueSurface,
): DataTypeFormatter | undefined {
  const own = surface === "detail" ? undefined : formatter?.[surface];
  return own ?? formatter?.default;
}

function renderEmptyFallback(
  options: ResolvedColumnRenderer["options"],
  surface: ColumnValueSurface,
  isNumeric: boolean,
): VNodeChild {
  const fallback =
    childOf(options?.fallback) ??
    (surface === "cell" ? DEFAULT_FALLBACK : DETAIL_FALLBACK);
  return isNumeric
    ? h("span", { class: NUMERIC_EMPTY_CELL_CLASS }, fallback)
    : fallback;
}

const PRICE_TYPE_ID = "price";

function displayOptionsOf(
  display: NonNullable<RenderableColumn["display"]>,
  typeOptions: ResolvedColumnRenderer["options"],
): ResolvedColumnRenderer["options"] {
  const own = display.options;
  if (!own) return typeOptions;
  if (display.type !== PRICE_TYPE_ID || own.unit !== undefined) return own;
  return { ...own, unit: typeOptions?.unit };
}

function resolveRenderer(column: RenderableColumn): ResolvedColumnRenderer {
  const typeOptions = column.type?.inputComponent?.options;
  if (!column.display) return { typeId: column.type?.id, options: typeOptions };
  const displayOptions = displayOptionsOf(column.display, typeOptions);
  return {
    typeId: column.display.type,
    options: { ...displayOptions, typeOptions, columnType: column.type?.id },
  };
}

function priceOptionsOf(
  column: RenderableColumn,
): ResolvedColumnRenderer["options"] | null {
  if (column.display?.type === PRICE_TYPE_ID) {
    return resolveRenderer(column).options;
  }
  if (column.type?.id === PRICE_TYPE_ID) {
    return column.type.inputComponent?.options;
  }
  return null;
}

/**
 * A figure over a column's values (the sum of a footer) in the main unit of
 * its currency when the column is a price kept in minor units, by its type or
 * its display, so a currency format writes 12.34 for 1234; any other figure
 * as it is.
 */
export function inColumnMainUnit(
  column: RenderableColumn,
  value: number,
): number {
  const options = priceOptionsOf(column);
  if (options === null) return value;
  const unit = isString(options?.unit) ? options.unit : undefined;
  const currency = isString(options?.currency) ? options.currency : undefined;
  return amountInMajorUnit(
    value,
    moneyUnitOf(unit),
    currencyCodeOf(currency, useDefaultCurrency()),
  );
}

/**
 * Renders a row's value for a column through the formatter of its data type
 * (or of its `display` data type), the way the grid draws its cells. The row
 * is handed to the formatter as a fourth argument, so a formatter can compose
 * a cell from sibling fields (an avatar next to a name, a badge after it).
 */
export function useColumnValueRenderer() {
  const { getDataType } = useDataTypes();
  const { locale } = useI18n();

  const isNumericColumn = (column: RenderableColumn): boolean => {
    const { typeId } = resolveRenderer(column);
    return !!typeId && !column.display && NUMERIC_TYPE_IDS.has(typeId);
  };

  const renderValue = (
    column: RenderableColumn,
    value: Parameters<DataTypeFormatter>[0],
    row: Parameters<DataTypeFormatter>[3],
    surface: ColumnValueSurface = "cell",
  ): VNodeChild => {
    const { typeId, options } = resolveRenderer(column);
    const isNumeric = surface !== "full" && isNumericColumn(column);
    const formatter = typeId ? getDataType(typeId)?.formatter : undefined;

    if (value === null || value === undefined) {
      if (formatter?.empty) {
        return childOf(formatter.empty(value, locale.value, options, row));
      }
      return renderEmptyFallback(options, surface, isNumeric);
    }

    const format = formatterFor(formatter, surface);
    const formatted = format
      ? format(value, locale.value, options, row)
      : value;

    if (!isString(formatted) && !isNumber(formatted)) {
      return childOf(formatted);
    }
    if (isNumeric) {
      const numericClass =
        surface === "detail" ? DETAIL_NUMERIC_CELL_CLASS : NUMERIC_CELL_CLASS;
      return h("span", { class: numericClass }, String(formatted));
    }
    if (!column.display && typeId && DATE_TYPE_IDS.has(typeId)) {
      return h("span", { class: DATE_CELL_CLASS }, String(formatted));
    }
    return formatted;
  };

  const renderColumnValue = (
    column: RenderableColumn,
    row: NonNullable<Parameters<DataTypeFormatter>[3]>,
    surface: ColumnValueSurface = "cell",
  ): VNodeChild => {
    const key = column.accessorKey ?? column.id;
    const value: unknown =
      key === undefined ? undefined : get(row, String(key));
    return renderValue(column, value, row, surface);
  };

  return { renderValue, renderColumnValue, isNumericColumn };
}
