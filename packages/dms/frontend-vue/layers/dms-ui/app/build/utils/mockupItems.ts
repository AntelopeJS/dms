import type { JsonValue } from "../../../../dms-core/app/types/json";
import {
  isBoolean,
  isNumber,
  isString,
} from "../../../../dms-core/app/utils/type-check";
import type { BlockItemAddress } from "./blockItems";
import { isObjectValue, type JsonObject } from "./json";
import type { MockupBlockType } from "./mockupCatalog";
import {
  choicesOf,
  controlOf,
  inOrder,
  type MockupInspectorField,
} from "./mockupInspector";
import type { MockupSpecNode } from "./mockupSpec";

function ownEntry<T>(
  table: Record<string, T> | undefined,
  key: string,
): T | undefined {
  return table && Object.hasOwn(table, key) ? table[key] : undefined;
}

function isScalar(value: JsonValue | undefined): boolean {
  return isString(value) || isNumber(value) || isBoolean(value);
}

/** The item of `node`'s option `address.option` at `address.index`, `undefined` when that option is no list or the position holds no object. */
export function itemAt(
  node: MockupSpecNode | undefined,
  address: BlockItemAddress,
): JsonObject | undefined {
  const list = ownEntry(node?.options, address.option);
  const item = Array.isArray(list) ? list[address.index] : undefined;
  return isObjectValue(item) ? item : undefined;
}

/** What the editor calls an item: its option's label and its place, as in `Cells #2`. */
export function itemLabel(
  block: MockupBlockType | undefined,
  address: BlockItemAddress,
): string {
  const label =
    ownEntry(block?.config, address.option)?.ui?.label ?? address.option;
  return `${label} #${address.index + 1}`;
}

/**
 * The fields the inspector offers for `item`, an element of the list option
 * `address.option` of `block`: the properties its schema describes that the
 * inspector has a control for, in `ui.order`. A property whose value in `item`
 * is a composed text, a list or an object is left out: the controls edit text,
 * numbers and switches, and would write over it.
 */
export function itemFields(
  block: MockupBlockType,
  address: BlockItemAddress,
  item: JsonObject,
): MockupInspectorField[] {
  const properties =
    ownEntry(block.config, address.option)?.items?.properties ?? {};
  const fields = Object.entries(properties).flatMap(([key, option]) => {
    const control =
      option.ui?.hidden || option.ui?.advanced ? undefined : controlOf(option);
    const held = Object.hasOwn(item, key) ? item[key] : undefined;
    if (!control || (held !== undefined && !isScalar(held))) return [];
    const field: MockupInspectorField = {
      key,
      label: option.ui?.label ?? key,
      control,
      option,
      fallback: option.default,
      choices: choicesOf(option),
    };
    return [field];
  });
  return inOrder(fields);
}

/**
 * The list `node` holds under `address.option`, with `key` of the item at
 * `address.index` set to `value` (removed when `value` is `undefined`) and
 * every other item and field as it was; `undefined` when `node` holds no such
 * item.
 */
export function withItemField(
  node: MockupSpecNode | undefined,
  address: BlockItemAddress,
  key: string,
  value: JsonValue | undefined,
): JsonValue[] | undefined {
  const list = ownEntry(node?.options, address.option);
  if (!Array.isArray(list) || !itemAt(node, address)) return undefined;
  return list.map((entry, index) => {
    if (index !== address.index || !isObjectValue(entry)) return entry;
    const fields = Object.entries(entry).filter(([name]) => name !== key);
    const at = Object.keys(entry).indexOf(key);
    if (value !== undefined) {
      fields.splice(at === -1 ? fields.length : at, 0, [key, value]);
    }
    return Object.fromEntries(fields);
  });
}
