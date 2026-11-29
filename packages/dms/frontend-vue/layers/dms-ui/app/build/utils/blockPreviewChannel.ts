import { isObject } from "../../../../dms-core/app/utils/type-check";

export const PREVIEW_CHANNEL = "dms-preview";

/** Whether a posted value is an object with fields, which the message files read the fields of. */
export function isRecord(
  value: Parameters<typeof isObject>[0],
): value is Record<string, unknown> {
  return isObject(value) && value !== null && !Array.isArray(value);
}
