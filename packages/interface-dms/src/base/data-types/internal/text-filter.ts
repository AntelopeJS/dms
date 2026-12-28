import type { ValueProxyOrValue } from "@antelopejs/interface-database";
import { parseValue } from "../../../utils/internal/value-parser";
import {
  isBoolean,
  isNull,
  isObject,
  isUndefined,
} from "../../../utils/internal/type-check";
import { DataType } from "../core";

/** @internal */
export type FilterArguments = Parameters<DataType["filter"]>;

/** The modes that read the typed text as the value it spells, and whether they keep the rows that differ. */
const SPELLED_VALUE_MODES = new Map([
  ["is", false],
  ["is_not", true],
  ["include", false],
  ["exclude", true],
]);

/**
 * Filters a column of texts. `is`, `is_not`, `include` and `exclude` read
 * `75001` as a number, which equals no stored text, so the typed text is
 * compared too. The value it spells still counts: a choice can be drawn over a
 * column of numbers.
 *
 * @internal
 */
export function filterText(
  type: DataType,
  [context, proxy, key, value, mode, row]: FilterArguments,
): ValueProxyOrValue<boolean> {
  const compare = (typed: string) =>
    DataType.prototype.filter.call(type, context, proxy, key, typed, mode, row);
  const text = String(value);
  const spelled = parseValue(text);
  const keepsOthers = SPELLED_VALUE_MODES.get(mode);
  if (isUndefined(keepsOthers) || spelled === text) return compare(text);

  const asText = compare(JSON.stringify(text));
  const isComparable =
    !isUndefined(spelled) &&
    (!isObject(spelled) || isNull(spelled) || spelled instanceof Date);
  if (isBoolean(asText) || !isComparable) return asText;
  return keepsOthers ? asText.and(compare(text)) : asText.or(compare(text));
}
