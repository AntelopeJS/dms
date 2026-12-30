import type { JsonValue } from "../../json";
import {
  isBoolean,
  isDate,
  isNull,
  isNumber,
  isObject,
  isString,
} from "./type-check";

/** @internal */
export type Primitive = Date | undefined | JsonValue;

const KEYWORD_VALUES = {
  true: true,
  false: false,
  null: null,
  undefined: undefined,
};

const KEYWORD_LOOKUP = new Map(Object.entries(KEYWORD_VALUES));
const ISO_DAY_LENGTH = "2024-01-01".length;

/**
 * Whether `value` and every value it holds is JSON, walked without recursion
 * so that no nesting depth `JSON.parse` accepts exhausts the stack.
 */
function isJsonValue(value: unknown): value is JsonValue {
  const pending: unknown[] = [value];
  while (pending.length > 0) {
    const next = pending.pop();
    if (isNull(next) || isString(next) || isNumber(next) || isBoolean(next)) {
      continue;
    }
    if (!isObject(next)) return false;
    for (const held of Object.values(next)) pending.push(held);
  }
  return true;
}

/** What `JSON.parse` answers, read as the value it holds. */
function parseJsonText(text: string): JsonValue {
  const parsed: unknown = JSON.parse(text);
  if (isJsonValue(parsed)) return parsed;
  throw new TypeError("JSON text parsed to a value JSON cannot hold");
}

const STRING_TYPE_PARSERS = [
  {
    test: isStringKeyword,
    parse: (value: string) => KEYWORD_LOOKUP.get(value),
  },
  {
    test: isStringNumber,
    parse: (value: string) => Number(value),
  },
  {
    test: isStringDate,
    parse: (value: string) => new Date(value),
  },
  {
    test: isStringJSON,
    parse: parseJsonText,
  },
];

/**
 * Parse a string value to its appropriate type
 * @param value String value to parse
 * @returns Parsed data (boolean, number, Date, object, array, null, undefined, or string).
 * Function-syntax strings remain unchanged; input is never executed as code.
 * @example
 * parseValue('true') // returns true
 * parseValue('42') // returns 42
 * parseValue('2024-01-01') // returns Date object
 * parseValue('{"key": "value"}') // returns {key: "value"}
 * parseValue('(x) => x * 2') // returns '(x) => x * 2'
 * parseValue('not a number') // returns 'not a number'
 * parseValue('null') // returns null
 * parseValue('undefined') // returns undefined
 *
 * @internal
 */
export function parseValue(value: string): Primitive {
  for (const parser of STRING_TYPE_PARSERS) {
    if (parser.test(value)) {
      return parser.parse(value);
    }
  }
  return value;
}

/** @internal */
export function isStringKeyword(value: string): boolean {
  return Object.keys(KEYWORD_VALUES).includes(value);
}

/** @internal */
export function isStringNumber(value: string): boolean {
  return value.trim() !== "" && !Number.isNaN(Number(value));
}

/**
 * Whether `value` is a valid ISO 8601 date string on a day of the calendar.
 *
 * @internal
 */
export function isStringDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z?)?$/.test(value)) {
    return false;
  }
  if (Number.isNaN(new Date(value).getTime())) return false;
  const day = value.slice(0, ISO_DAY_LENGTH);
  return new Date(day).toISOString().startsWith(day);
}

/**
 * @returns True if value is valid JSON of any kind, including scalars
 * @internal
 */
export function isStringJSON(value: string): boolean {
  try {
    JSON.parse(value);
    return true;
  } catch {
    return false;
  }
}

const PRIMITIVE_TYPE_VALIDATORS = [
  isString,
  isNumber,
  isBoolean,
  isDate,
  isNull,
];
/** @internal */
export function assertPrimitiveValue(
  value: unknown,
): asserts value is string | number | boolean | Date | null {
  if (PRIMITIVE_TYPE_VALIDATORS.some((test) => test(value))) {
    return;
  }
  throw new Error(
    `Value must be a string, number, boolean, or Date for is comparison. Got: ${typeof value}`,
  );
}
