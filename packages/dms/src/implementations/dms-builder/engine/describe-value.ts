import type { ConfigValue } from "@antelopejs/interface-dms-builder";
import { isIndexable } from "./guards";

/** A rejected value, as it appears in a validation message. */
export function describeValue(
  value: ConfigValue | bigint | symbol | undefined,
): string {
  try {
    const json = JSON.stringify(value);
    if (json !== undefined) return json;
  } catch {}
  return isIndexable(value) || Array.isArray(value)
    ? Object.prototype.toString.call(value)
    : String(value);
}
