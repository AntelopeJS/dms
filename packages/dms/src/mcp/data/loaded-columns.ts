import type { JsonValue } from "@antelopejs/interface-dms/json";
import { z } from "zod";
import type { DataRow } from "./datasets";
import type { DataTable } from "./layouts";

/** The JSON types a value is told apart by, tried in order; anything else is an `object`. */
const JSON_TYPES = [
  ["null", z.null()],
  ["array", z.array(z.unknown())],
  ["string", z.string()],
  ["number", z.number()],
  ["boolean", z.boolean()],
] as const;

/** The JSON type of a value. */
export type JsonType = (typeof JSON_TYPES)[number][0] | "object";

/** The JSON type of `value`. */
export function jsonTypeOf(value: JsonValue): JsonType {
  const found = JSON_TYPES.find(
    ([, schema]) => schema.safeParse(value).success,
  );
  return found === undefined ? "object" : found[0];
}

/**
 * A loaded dataset's column: its field, the DMS type its table declares for
 * it, whether it holds texts by language, and the JSON types its loaded
 * values hold.
 */
export interface LoadedColumn {
  field: string;
  type?: string;
  localized?: true;
  valueTypes: JsonType[];
}

/**
 * The columns of a loaded dataset: the table's listed columns, then any other
 * field its rows hold, each with the JSON types of its values. Never a value.
 */
export function columnsOf(
  table: DataTable,
  rows: readonly DataRow[],
): LoadedColumn[] {
  const valueTypes = new Map<string, Set<JsonType>>(
    table.columns
      .filter((column) => column.redacted !== true)
      .map((column) => [column.field, new Set()]),
  );
  for (const row of rows) {
    for (const [field, value] of Object.entries(row)) {
      const types = valueTypes.get(field) ?? new Set();
      types.add(jsonTypeOf(value));
      valueTypes.set(field, types);
    }
  }
  const declared = new Map(
    table.columns.map((column) => [column.field, column]),
  );
  return [...valueTypes].map(([field, types]) => ({
    field,
    type: declared.get(field)?.type,
    localized: declared.get(field)?.localized,
    valueTypes: [...types].sort(),
  }));
}
