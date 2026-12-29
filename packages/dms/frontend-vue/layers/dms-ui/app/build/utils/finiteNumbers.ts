import type { JsonValue } from "#dms-core/app/types/json";
import { isNumber, isObject } from "#dms-core/app/utils/type-check";

/** Keeps only the finite numeric entries of a stored JSON record. */
export function readFiniteNumbers(
  value: JsonValue | undefined,
): Record<string, number> {
  if (!isObject(value) || value === null) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, number] =>
        isNumber(entry[1]) && Number.isFinite(entry[1]),
    ),
  );
}
