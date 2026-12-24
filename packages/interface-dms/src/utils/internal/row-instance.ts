import type { Table } from "@antelopejs/interface-database-decorators";
import { isString } from "./type-check";

const INSTANCE_FIELD = "_instance";

/** Whether `row` holds an `_instance` field itself, whatever its value. */
function ownsInstanceField<Row extends object>(
  row: Row,
): row is Row & { [INSTANCE_FIELD]: unknown } {
  return Object.hasOwn(row, INSTANCE_FIELD);
}

/** @internal */
export function getRowInstance(row: Table): string {
  const instance = ownsInstanceField(row) ? row[INSTANCE_FIELD] : undefined;
  if (!isString(instance)) {
    throw new TypeError(
      "The row carries no _instance id: only a cross-instance query stamps one",
    );
  }
  return instance;
}
