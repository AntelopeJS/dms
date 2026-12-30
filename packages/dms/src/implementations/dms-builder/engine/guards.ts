import type {
  ConfigObject,
  ConfigValue,
} from "@antelopejs/interface-dms-builder";
import { isString } from "./scalar-guards";

export function isOptionalString(value: unknown): value is string | undefined {
  return value === undefined || isString(value);
}

export function isStringRecord(
  value: unknown,
): value is Record<string, string> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every(isString)
  );
}

/** Whether a value met at run time can be read by property name: an object, an array or a function. */
export function isIndexable(value: unknown): value is Record<string, unknown> {
  return (
    (typeof value === "object" && value !== null) || typeof value === "function"
  );
}

/** Whether a literal value read from source is an object, not an array or a scalar. */
export function isLiteralObject(value: ConfigValue): value is ConfigObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isCallable(
  value: unknown,
): value is (...args: never[]) => void {
  return typeof value === "function";
}
