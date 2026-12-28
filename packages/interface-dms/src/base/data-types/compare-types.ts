import type { RequestContext } from "@antelopejs/interface-api";
import type {
  ValueProxy,
  ValueProxyOrValue,
} from "@antelopejs/interface-database";
import {
  assertPrimitiveValue,
  parseValue,
  type Primitive,
} from "../../utils/internal/value-parser";
import {
  isBoolean,
  isNumber,
  isString,
  isUndefined,
} from "../../utils/internal/type-check";
import { whenValueSet } from "./internal/compare-types";
import { type DataCompareMode, RegisterDataCompareMode } from "./core";

/** The row {@link DataCompareMode} hands every mode, which none of these reads. */
type ComparedRow = Parameters<DataCompareMode["filter"]>[4];

/** The kind of a parsed filter value an error message names, spelled as `typeof` spells it. */
function primitiveKind(value: Primitive): string {
  if (isString(value)) return "string";
  if (isNumber(value)) return "number";
  if (isBoolean(value)) return "boolean";
  if (isUndefined(value)) return "undefined";
  return "object";
}

/**
 * The compare modes the DMS registers, for a data type to list in its
 * `compareModes`. The id each is registered under appears in a filter query
 * (`filter_status=is:draft`).
 *
 * `is`, `is_not`, `include`, `exclude` and the ordering modes read the text of
 * the filter as the number, boolean, date or `null` it spells, and as text
 * otherwise. A date is compared as epoch milliseconds, so a type that stores
 * `Date` values overrides `DataType.filter`, as `DateType` does. `StringType`,
 * `PhoneType` and `SelectType` override it to compare the text as typed too.
 */
export namespace DefaultDataCompareTypes {
  @RegisterDataCompareMode("is")
  export class Is implements DataCompareMode {
    filter(
      _context: RequestContext,
      proxy: ValueProxy<unknown>,
      _key: string,
      value: string,
      _row: ComparedRow,
    ): ValueProxyOrValue<boolean> {
      const parsedValue = parseValue(value);
      assertPrimitiveValue(parsedValue);

      if (parsedValue instanceof Date) {
        return proxy.eq(parsedValue.getTime());
      }
      return proxy.eq(parsedValue);
    }
  }

  @RegisterDataCompareMode("is_not")
  export class IsNot implements DataCompareMode {
    filter(
      _context: RequestContext,
      proxy: ValueProxy<unknown>,
      _key: string,
      value: string,
      _row: ComparedRow,
    ): ValueProxyOrValue<boolean> {
      const parsedValue = parseValue(value);
      assertPrimitiveValue(parsedValue);

      if (parsedValue instanceof Date) {
        return proxy.ne(parsedValue.getTime());
      }
      return proxy.ne(parsedValue);
    }
  }

  /**
   * Leaves out a row whose field is empty. Throws when the value is neither a
   * number nor a date.
   */
  @RegisterDataCompareMode("greater_than")
  export class GreaterThan implements DataCompareMode {
    filter(
      _context: RequestContext,
      proxy: ValueProxy<unknown>,
      _key: string,
      value: string,
      _row: ComparedRow,
    ): ValueProxyOrValue<boolean> {
      const parsedValue = parseValue(value);

      if (!isNumber(parsedValue) && !(parsedValue instanceof Date)) {
        throw new Error(
          `Value must be a number or Date for greater than comparison. Got: ${primitiveKind(parsedValue)}`,
        );
      }

      if (parsedValue instanceof Date) {
        return whenValueSet(proxy, proxy.gt(parsedValue.getTime()));
      }
      return whenValueSet(proxy, proxy.gt(parsedValue));
    }
  }

  /**
   * Leaves out a row whose field is empty. Throws when the value is neither a
   * number nor a date.
   */
  @RegisterDataCompareMode("less_than")
  export class LessThan implements DataCompareMode {
    filter(
      _context: RequestContext,
      proxy: ValueProxy<unknown>,
      _key: string,
      value: string,
      _row: ComparedRow,
    ): ValueProxyOrValue<boolean> {
      const parsedValue = parseValue(value);

      if (!isNumber(parsedValue) && !(parsedValue instanceof Date)) {
        throw new Error(
          `Value must be a number or Date for less than comparison. Got: ${primitiveKind(parsedValue)}`,
        );
      }

      if (parsedValue instanceof Date) {
        return whenValueSet(proxy, proxy.lt(parsedValue.getTime()));
      }
      return whenValueSet(proxy, proxy.lt(parsedValue));
    }
  }

  /**
   * Leaves out a row whose field is empty. Throws when the value is neither a
   * number nor a date.
   */
  @RegisterDataCompareMode("greater_than_or_equal_to")
  export class GreaterThanOrEqualTo implements DataCompareMode {
    filter(
      _context: RequestContext,
      proxy: ValueProxy<unknown>,
      _key: string,
      value: string,
      _row: ComparedRow,
    ): ValueProxyOrValue<boolean> {
      const parsedValue = parseValue(value);

      if (!isNumber(parsedValue) && !(parsedValue instanceof Date)) {
        throw new Error(
          `Value must be a number or Date for greater than or equal to comparison. Got: ${primitiveKind(parsedValue)}`,
        );
      }

      if (parsedValue instanceof Date) {
        return whenValueSet(proxy, proxy.ge(parsedValue.getTime()));
      }
      return whenValueSet(proxy, proxy.ge(parsedValue));
    }
  }

  /**
   * Leaves out a row whose field is empty. Throws when the value is neither a
   * number nor a date.
   */
  @RegisterDataCompareMode("less_than_or_equal_to")
  export class LessThanOrEqualTo implements DataCompareMode {
    filter(
      _context: RequestContext,
      proxy: ValueProxy<unknown>,
      _key: string,
      value: string,
      _row: ComparedRow,
    ): ValueProxyOrValue<boolean> {
      const parsedValue = parseValue(value);

      if (!isNumber(parsedValue) && !(parsedValue instanceof Date)) {
        throw new Error(
          `Value must be a number or Date for less than or equal to comparison. Got: ${primitiveKind(parsedValue)}`,
        );
      }

      if (parsedValue instanceof Date) {
        return whenValueSet(proxy, proxy.le(parsedValue.getTime()));
      }
      return whenValueSet(proxy, proxy.le(parsedValue));
    }
  }

  /**
   * The field is `null` or missing. An empty text and an empty list are values,
   * so they do not count as empty. Takes no value.
   */
  @RegisterDataCompareMode("is_empty", true)
  export class IsEmpty implements DataCompareMode {
    filter(
      _context: RequestContext,
      proxy: ValueProxy<unknown>,
      _key: string,
      _value: string,
      _row: ComparedRow,
    ): ValueProxyOrValue<boolean> {
      return proxy.default(null).eq(null);
    }
  }

  /**
   * The field holds a value, an empty text or an empty list included. Takes no
   * value.
   */
  @RegisterDataCompareMode("is_not_empty", true)
  export class IsNotEmpty implements DataCompareMode {
    filter(
      _context: RequestContext,
      proxy: ValueProxy<unknown>,
      _key: string,
      _value: string,
      _row: ComparedRow,
    ): ValueProxyOrValue<boolean> {
      return proxy.default(null).ne(null);
    }
  }

  function epochBound(bound: Primitive): number | undefined {
    if (bound instanceof Date) {
      return bound.getTime();
    }
    return isNumber(bound) ? bound : undefined;
  }

  /**
   * Takes two numbers or dates split by a comma (`10,20`), both included. Leaves
   * out a row whose field is empty. Throws for any other value.
   */
  @RegisterDataCompareMode("is_between")
  export class IsBetween implements DataCompareMode {
    filter(
      _context: RequestContext,
      proxy: ValueProxy<unknown>,
      _key: string,
      value: string,
      _row: ComparedRow,
    ): ValueProxyOrValue<boolean> {
      const bounds = value
        .split(",")
        .map((bound) => epochBound(parseValue(bound.trim())));
      const [min, max] = bounds;

      if (bounds.length !== 2 || min === undefined || max === undefined) {
        throw new Error(
          `Value must be an array of two numbers or dates for is_between comparison. Got: ${value}`,
        );
      }

      return whenValueSet(proxy, proxy.ge(min).and(proxy.le(max)));
    }
  }

  function arrayOrEmpty(proxy: ValueProxy<unknown>): ValueProxy<unknown[]> {
    // SAFETY: The proxy reads an array or nothing exactly when the column's value is one. DataType.filter runs a mode only for a type that lists it, and of the types this package registers only multiple selects and multiple relations list include and exclude, each validating its value as an array before the data API stores it; a row written past that validation with another value, a module's type that lists them over other values, or a direct call of Include or Exclude's filter, breaks this.
    return (proxy as ValueProxy<unknown[]>).default([]);
  }

  /**
   * The list the field holds has the value. A missing list counts as empty, so
   * its row is left out.
   */
  @RegisterDataCompareMode("include")
  export class Include implements DataCompareMode {
    filter(
      _context: RequestContext,
      proxy: ValueProxy<unknown>,
      _key: string,
      value: string,
      _row: ComparedRow,
    ): ValueProxyOrValue<boolean> {
      const parsedValue = parseValue(value);
      assertPrimitiveValue(parsedValue);

      return arrayOrEmpty(proxy).includes(parsedValue);
    }
  }

  /**
   * The list the field holds does not have the value. A missing list counts as
   * empty, so its row is kept.
   */
  @RegisterDataCompareMode("exclude")
  export class Exclude implements DataCompareMode {
    filter(
      _context: RequestContext,
      proxy: ValueProxy<unknown>,
      _key: string,
      value: string,
      _row: ComparedRow,
    ): ValueProxyOrValue<boolean> {
      const parsedValue = parseValue(value);
      assertPrimitiveValue(parsedValue);

      return arrayOrEmpty(proxy).includes(parsedValue).not();
    }
  }

  const REGEX_SPECIAL_CHARS = /[.*+?^${}()|[\]\\]/g;

  /**
   * Escapes the characters a regular expression gives a meaning to, so a text a
   * user typed matches itself inside a pattern.
   */
  export function escapeRegex(str: string): string {
    return str.replace(REGEX_SPECIAL_CHARS, "\\$&");
  }

  /** The text of the field holds the value, upper and lower case alike. */
  @RegisterDataCompareMode("contains")
  export class Contains implements DataCompareMode {
    filter(
      _context: RequestContext,
      proxy: ValueProxy<unknown>,
      _key: string,
      value: string,
      _row: ComparedRow,
    ): ValueProxyOrValue<boolean> {
      const dbVal = proxy;
      const escapedValue = escapeRegex(value);
      return dbVal.match(`(?i)${escapedValue}`);
    }
  }

  /** Reverses {@link Contains}, which ignores case. */
  @RegisterDataCompareMode("not_contains")
  export class NotContains implements DataCompareMode {
    filter(
      _context: RequestContext,
      proxy: ValueProxy<unknown>,
      _key: string,
      value: string,
      _row: ComparedRow,
    ): ValueProxyOrValue<boolean> {
      const dbVal = proxy;
      const escapedValue = escapeRegex(value);
      return dbVal.match(`(?i)${escapedValue}`).not();
    }
  }

  /**
   * One text of the list the field holds contains the value, upper and lower
   * case alike. {@link Include} needs the whole text to be equal. A missing list
   * counts as empty, so its row is left out.
   */
  @RegisterDataCompareMode("array_contains_string")
  export class ArrayContainsString implements DataCompareMode {
    filter(
      _context: RequestContext,
      proxy: ValueProxy<unknown>,
      _key: string,
      value: string,
      _row: ComparedRow,
    ): ValueProxyOrValue<boolean> {
      // SAFETY: The proxy reads an array of strings or nothing exactly when the column's value is one. DataType.filter runs a mode only for a type that lists it, and of the types this package registers only tags, multiple selects and multiple relations list array_contains_string, each validating its value as an array of strings (a select's items as their String() forms) before the data API stores it; a row written past that validation with another value, a module's type that lists it over other values, or a direct call of ArrayContainsString's filter, breaks this.
      const dbVal = proxy as ValueProxy<string[]>;
      const escapedValue = escapeRegex(value);

      return dbVal
        .default([])
        .filter((item: ValueProxy<string>) => {
          return item.match(`(?i)${escapedValue}`);
        })
        .count()
        .gt(0);
    }
  }
}
