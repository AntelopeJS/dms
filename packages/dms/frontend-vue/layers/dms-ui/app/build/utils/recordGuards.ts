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

/** Whether `value` is absent or a list whose every entry satisfies `isItem`. */
export function isOptionalList(
  value: Parameters<typeof isObject>[0],
  isItem: (item: Parameters<typeof isObject>[0]) => boolean,
): boolean {
  return value === undefined || (Array.isArray(value) && value.every(isItem));
}

/** Plain data value: primitives, lists, and string-keyed records. */
export type PlainValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | readonly PlainValue[]
  | { readonly [key: string]: PlainValue };

function isPlainList(value: PlainValue): value is readonly PlainValue[] {
  return Array.isArray(value);
}

function isPlainRecord(
  value: PlainValue,
): value is { readonly [key: string]: PlainValue } {
  return isObject(value) && value !== null && !isPlainList(value);
}

/** Whether two plain values (primitives, lists and plain records) hold the same data. */
export function isSameValue(left: PlainValue, right: PlainValue): boolean {
  if (isPlainList(left) && isPlainList(right))
    return (
      left.length === right.length &&
      left.every((item, index) => isSameValue(item, right.at(index)))
    );
  if (isPlainRecord(left) && isPlainRecord(right)) {
    const keys = Object.keys(left);
    return (
      keys.length === Object.keys(right).length &&
      keys.every(
        (key) =>
          Object.hasOwn(right, key) && isSameValue(left[key], right[key]),
      )
    );
  }
  return Object.is(left, right);
}
