import type { Class } from "@antelopejs/interface-core/decorators";
import type { DataType } from "../data-type";

/**
 * The registered data type classes, by id.
 *
 * @internal
 */
export const dataTypes = new Map<string, Class<DataType>>();

/**
 * The ids of the registered data types, sorted: what a type id may name.
 *
 * @internal
 */
export function registeredDataTypeIds(): string[] {
  return [...dataTypes.keys()].sort();
}
