export type JsonValue =
  | null
  | boolean
  | number
  | string
  | readonly JsonValue[]
  | JsonObject;

export interface JsonObject {
  readonly [key: string]: JsonValue;
}

const DEPTH = 64;

function isJsonValue(value: unknown): value is JsonValue {
  if (value === null) return true;
  switch (typeof value) {
    case "boolean":
    case "string":
      return true;
    case "number":
      return Number.isFinite(value);
    case "object":
      return Array.isArray(value)
        ? value.every(isJsonValue)
        : Object.values(value).every(isJsonValue);
    default:
      return false;
  }
}

export function isJsonArray(value: JsonValue): value is readonly JsonValue[] {
  return Array.isArray(value);
}

function nestsDeeper(value: JsonValue, levels: number): boolean {
  if (!isJsonArray(value) && !isJsonObject(value)) return false;
  if (levels === 0) return true;
  const children = isJsonArray(value) ? value : Object.values(value);
  return children.some((child) => nestsDeeper(child, levels - 1));
}

export function isJsonObject(value: JsonValue): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isString(value: JsonValue | undefined): value is string {
  return typeof value === "string";
}

export function property(
  object: JsonObject,
  key: string,
): JsonValue | undefined {
  return Object.hasOwn(object, key) ? object[key] : undefined;
}

export function parseJson(text: string): JsonValue | Error {
  try {
    const parsed: unknown = JSON.parse(text);
    if (!isJsonValue(parsed)) {
      return new Error(
        "is not valid JSON: holds a number JSON cannot represent",
      );
    }
    return nestsDeeper(parsed, DEPTH)
      ? new Error(
          `nests more than ${DEPTH} levels deep, the most a design file may`,
        )
      : parsed;
  } catch (error) {
    return new Error(
      `is not valid JSON: ${error instanceof Error ? error.message : "is not JSON"}`,
    );
  }
}
