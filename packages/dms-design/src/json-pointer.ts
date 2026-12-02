import { isJsonObject, type JsonValue, property } from "./json";

export type Pointer = readonly string[];

const ARRAY_INDEX = /^(?:0|[1-9]\d*)$/u;
const UNDEFINED_ESCAPE = /~(?![01])/u;

function isJsonArray(value: JsonValue): value is readonly JsonValue[] {
  return Array.isArray(value);
}

function decoded(fragment: string): string | undefined {
  try {
    return decodeURIComponent(fragment);
  } catch {
    return undefined;
  }
}

export function fragmentPointer(fragment: string): Pointer | undefined {
  const pointer = decoded(fragment);
  if (pointer === "") return [];
  if (pointer === undefined || !pointer.startsWith("/")) return undefined;
  const tokens = pointer.slice(1).split("/");
  return tokens.some((token) => UNDEFINED_ESCAPE.test(token))
    ? undefined
    : tokens.map((token) => token.replaceAll("~1", "/").replaceAll("~0", "~"));
}

export function formatPointer(pointer: Pointer): string {
  return `#${pointer
    .map((token) => `/${token.replaceAll("~", "~0").replaceAll("/", "~1")}`)
    .join("")}`;
}

function child(value: JsonValue, token: string): JsonValue | undefined {
  if (isJsonObject(value)) return property(value, token);
  return isJsonArray(value) && ARRAY_INDEX.test(token)
    ? value[Number(token)]
    : undefined;
}

export function valueAt(
  document: JsonValue,
  pointer: Pointer,
): JsonValue | undefined {
  return pointer.reduce<JsonValue | undefined>(
    (value, token) => (value === undefined ? undefined : child(value, token)),
    document,
  );
}

export function holds(outer: Pointer, inner: Pointer): boolean {
  return (
    outer.length <= inner.length &&
    outer.every((token, index) => token === inner[index])
  );
}
