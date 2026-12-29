import type {
  DataType,
  DataTypeFilterEditorValue,
} from "#dms-core/app/composables/data-types/useDataType";
import type { TableFilter } from "../../../components/table/TableRoot.vue";
import { isString } from "#dms-core/app/utils/type-check";

const LIST_SEPARATOR = ",";

/** A number type's filter: the number a numeric text names, else the text. */
export const numberFilterEditorValue: DataTypeFilterEditorValue = (text) => {
  const parsed = Number(text);
  return text.trim() !== "" && Number.isFinite(parsed) ? parsed : text;
};

/** A date's filter: the days written with commas, a single day as written. */
export const dateFilterEditorValue: DataTypeFilterEditorValue = (text) =>
  text.includes(LIST_SEPARATOR)
    ? text.split(LIST_SEPARATOR).map((item) => item.trim())
    : text;

/**
 * The value a filter's editor reads: a declared text value converted by its
 * column's data type, any other value as it is.
 */
export function filterEditorValue(
  dataType: Pick<DataType, "filterEditorValue"> | undefined,
  mode: string,
  value: TableFilter["value"],
): TableFilter["value"] {
  if (!isString(value) || !dataType?.filterEditorValue) return value;
  return dataType.filterEditorValue(value, mode);
}
