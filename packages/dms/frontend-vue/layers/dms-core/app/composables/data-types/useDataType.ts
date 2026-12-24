import type { Component } from "vue";

export type RecordWithDefault<T> = Record<string, T> & { default: T };

/**
 * Turns a value into its display. `row` is the whole listed row when the value
 * is drawn in a table (cell, detail band), so a formatter can compose sibling
 * fields; it is absent elsewhere (forms, filters) and must be optional.
 *
 * Keys of a data type's `formatter` record: `default` (required), `cell` (a
 * shorter grid rendering), `full` (the whole value, for a `fullWidth` field of
 * a detail band), `empty` (drawn instead of the fallback for a null/undefined
 * value), and one per compare mode for filter chips. An entry for a compare mode
 * returns a text: for anything else, the chip shows the stored value.
 *
 * @typeParam Value - What a field of the row holds, the formatted one included.
 * @typeParam Options - The options of the field's control.
 * @typeParam Display - What the formatter draws.
 */
export type DataTypeFormatter<
  Value = unknown,
  Options = unknown,
  Display = unknown,
> = (
  value: Value,
  locale: string,
  options?: Options,
  row?: Record<string, Value>,
) => Display;

/**
 * Reshapes a server value into its form-state representation.
 * Must be idempotent: form reset re-applies the mapper to values that
 * may already be mapped (e.g. restored from a submit-success snapshot).
 *
 * @typeParam Value - The field's value, as served and as held.
 * @typeParam Options - The options of the field's control.
 */
export type BeforeStateMapper<Value = unknown, Options = unknown> = (
  value: Value,
  options?: Options,
) => Value;

/**
 * Whether two values of a data type are the same value, whatever shape each
 * comes in: a form compares the value it loaded from the server with the one
 * its control holds through it, to tell an edited field from an untouched one.
 *
 * @typeParam Value - The field's value, as served and as held.
 * @typeParam Options - The options of the field's control.
 */
export type DataTypeValueComparer<Value = unknown, Options = unknown> = (
  left: Value,
  right: Value,
  options?: Options,
) => boolean;

/**
 * The value a filter chip's editor holds for a filter value a view declared
 * as text (`"0"`, `"2026-10-01,2026-10-15"`), under a compare mode: a number
 * input refuses `"0"`, a date range wants its two days. The filter itself
 * keeps its text, so the query is unchanged.
 */
export type DataTypeFilterEditorValue<Value = unknown> = (
  text: string,
  mode: string,
) => Value;

/**
 * Where the rows a value names are read: the `select` route of the table a
 * relation points to, and the keys its rows carry their label and value under
 * (`label` and `value` unless mapped).
 */
export interface DataTypeSelectSource {
  searchUrl: string;
  keyMapping?: { label?: string; value?: string };
}

export interface DataType {
  id: string;
  formatter?: RecordWithDefault<DataTypeFormatter>;
  beforeStateMapper?: BeforeStateMapper;
  /**
   * How two values of the type compare, for a type whose server value and
   * form state differ in shape (a relation loaded as its row, held as its id)
   * or whose order does not count. Without it, values compare deeply.
   */
  isSameValue?: DataTypeValueComparer;
  /** Without it, a filter's editor reads a declared text value as is. */
  filterEditorValue?: DataTypeFilterEditorValue;
  /**
   * For a type whose value holds the ids of rows another table serves (a
   * relation): where those rows are read, from the options of the type's
   * control. A filter chip or a read-only list names the ids through it.
   */
  selectSource?: (
    options: Parameters<DataTypeFormatter>[2],
  ) => DataTypeSelectSource | undefined;
  displayComponent?: Component;
}
const dataTypes = new Map<string, DataType>();

export const useDataTypes = () => {
  function registerDataType(dataType: DataType) {
    dataTypes.set(dataType.id, dataType);
  }

  function getDataType(id: string) {
    return dataTypes.get(id);
  }

  return {
    registerDataType,
    getDataType,
  };
};
