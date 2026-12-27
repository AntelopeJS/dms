import { ownValue } from "#dms-core/app/utils/own-value";
import type { TableFilter } from "../../../components/table/TableRoot.vue";
import { isString } from "#dms-core/app/utils/type-check";
import { filterEditorValue } from "./filterEditorValue";

interface FilterColumn {
  value: string;
  label: string;
  type?: Pick<DataTypeConfig, "id"> &
    Partial<Pick<DataTypeConfig, "inputComponent">>;
}

const DAY_MS = 24 * 60 * 60 * 1000;

const NOW_TOKEN = /\{\{\s*now(?:\s*([+-])\s*(\d+)d)?\s*\}\}/g;
const BETWEEN_MODE = "is_between";
const BETWEEN_SEPARATOR = ",";

/** A filter value with its `{{now±Nd}}` tokens replaced by that instant. */
export function resolveNowTokens(value: string, now = Date.now()): string {
  return value.replace(NOW_TOKEN, (_match, sign?: string, days?: string) => {
    const offset = sign ? Number(`${sign}${days}`) * DAY_MS : 0;
    return new Date(now + offset).toISOString();
  });
}

/**
 * The value as the formatters read it: tokens resolved, an `is_between` bound
 * pair written as text (`a,b`, the way the query sends it) split, and any
 * other text converted by the data type as the filter's editor reads it.
 */
const readableValue = (
  filter: TableFilter,
  dataType: DataType,
): TableFilter["value"] => {
  if (!isString(filter.value)) return filter.value;
  const value = resolveNowTokens(filter.value);
  if (filter.mode !== BETWEEN_MODE) {
    return filterEditorValue(dataType, filter.mode, value);
  }
  return value.split(BETWEEN_SEPARATOR).map((bound) => bound.trim());
};

export function formatFilterValue(
  filter: TableFilter,
  columns: FilterColumn[],
  getDataType: (id: string) => DataType | undefined,
  locale: string,
): string {
  if (filter.value == null || filter.value === "") return "";

  const column = columns.find((col) => col.value === filter.accessorKey);
  if (!column || !column.type) return String(filter.value);

  const dataType = getDataType(column.type.id);
  if (!dataType?.formatter) return String(filter.value);

  const formatter =
    ownValue(dataType.formatter, filter.mode) || dataType.formatter.default;

  try {
    const result = formatter(
      readableValue(filter, dataType),
      locale,
      column.type.inputComponent?.options,
    );
    return isString(result) && result !== "" ? result : String(filter.value);
  } catch {
    return String(filter.value);
  }
}
