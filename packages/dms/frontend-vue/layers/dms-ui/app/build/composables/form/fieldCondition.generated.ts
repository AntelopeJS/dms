/**
 * The one answer to a {@link FieldCondition}, for the data routes and the dashboard.
 *
 * Copied from interface-dms's `base/internal/field-condition.ts` by `pnpm interface-copies`: edit that file.
 *
 * @packageDocumentation
 */
import type {
  FieldCondition,
  FieldConditionTests,
  FieldTest,
} from "../../../composables/form/types/field";
import { isNumber, isObject, isString } from "#dms-core/app/utils/type-check";

type HeldValue = FieldConditionTests["in"][number];

const DAY_LENGTH = "2026-06-01".length;
const DATE_TEXT =
  /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)?$/;
const TIME_WITHOUT_ZONE = /T[\d:.]+$/;
const BLANK_TEXT = /^(?:\s|<p><\/p>)*$/;

function dateText(value: HeldValue): string | undefined {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? undefined : value.toISOString();
  }
  return isString(value) && DATE_TEXT.test(value) ? value : undefined;
}

const utcInstantOf = (text: string): number =>
  Date.parse(TIME_WITHOUT_ZONE.test(text) ? `${text}Z` : text);

/** @internal */
export function differenceOrNaN(value: HeldValue, bound: HeldValue): number {
  if (isNumber(bound)) return isNumber(value) ? value - bound : Number.NaN;
  const held = dateText(value);
  const limit = dateText(bound);
  if (held === undefined || limit === undefined) return Number.NaN;
  const isWholeDay = limit.length === DAY_LENGTH;
  return (
    utcInstantOf(isWholeDay ? held.slice(0, DAY_LENGTH) : held) -
    utcInstantOf(limit)
  );
}

function isPlainObject(value: HeldValue): value is object {
  if (!isObject(value) || value === null) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function isEmpty(value: HeldValue): boolean {
  if (value === undefined || value === null || Number.isNaN(value)) return true;
  if (isString(value)) return BLANK_TEXT.test(value);
  return (
    (Array.isArray(value) || isPlainObject(value)) &&
    Object.values(value).every((part) => isEmpty(part))
  );
}

function meetsTest(test: FieldTest, value: HeldValue): boolean {
  if ("in" in test) return test.in.includes(value ?? null);
  if ("empty" in test) return isEmpty(value);
  if ("filled" in test) return !isEmpty(value);
  if ("greater" in test) return differenceOrNaN(value, test.greater) > 0;
  if ("atLeast" in test) return differenceOrNaN(value, test.atLeast) >= 0;
  if ("less" in test) return differenceOrNaN(value, test.less) < 0;
  return differenceOrNaN(value, test.atMost) <= 0;
}

/** @internal */
export function meetsFieldCondition<Value>(
  condition: FieldCondition,
  values: Readonly<Record<string, Value>>,
): boolean {
  if ("all" in condition) {
    return condition.all.every((part) => meetsFieldCondition(part, values));
  }
  if ("any" in condition) {
    return condition.any.some((part) => meetsFieldCondition(part, values));
  }
  if ("not" in condition) return !meetsFieldCondition(condition.not, values);
  const { field } = condition;
  const isTrackedAndHeld =
    Reflect.has(values, field) && Object.hasOwn(values, field);
  return meetsTest(condition, isTrackedAndHeld ? values[field] : undefined);
}

interface PlacedFieldTest {
  path: string;
  test: FieldTest;
}

/** @internal */
export function fieldTestsOf(
  condition: FieldCondition,
  path = "",
): PlacedFieldTest[] {
  if ("all" in condition) {
    return condition.all.flatMap((part, index) =>
      fieldTestsOf(part, `${path}.all[${index}]`),
    );
  }
  if ("any" in condition) {
    return condition.any.flatMap((part, index) =>
      fieldTestsOf(part, `${path}.any[${index}]`),
    );
  }
  if ("not" in condition) return fieldTestsOf(condition.not, `${path}.not`);
  return [{ path, test: condition }];
}
