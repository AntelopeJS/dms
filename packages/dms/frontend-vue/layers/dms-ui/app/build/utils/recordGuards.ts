import { isObject, isString } from "../../../../dms-core/app/utils/type-check";

/** Whether `value` is a plain record: an object that is neither `null` nor a list. */
export function isRecord(
  value: Parameters<typeof isObject>[0],
): value is Record<string, unknown> {
  return isObject(value) && value !== null && !Array.isArray(value);
}

/** Whether `value` is absent or `"footer"`, the one placement a category has. */
export function isOptionalFooterPlacement(
  value: Parameters<typeof isString>[0],
): boolean {
  return value === undefined || value === "footer";
}

/** Whether `value` is absent or a string. */
export function isOptionalString(
  value: Parameters<typeof isString>[0],
): boolean {
  return value === undefined || isString(value);
}
