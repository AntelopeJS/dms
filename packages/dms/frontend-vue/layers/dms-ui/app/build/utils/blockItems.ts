/** Attribute the root element of each static item of a list block carries: `<option>:<index>`. */
export const BLOCK_ITEM_ATTRIBUTE = "data-dms-item";

/** Where an item sits in its block: the option that holds the items, and the item's position in it. */
export interface BlockItemAddress {
  option: string;
  index: number;
}

const INDEX_PATTERN = /^\d+$/;

/** The value of {@link BLOCK_ITEM_ATTRIBUTE} for `address`. */
export function blockItemAttribute(address: BlockItemAddress): string {
  return `${address.option}:${address.index}`;
}

/** The address an attribute value names, `undefined` when it names none. */
export function parseBlockItemAttribute(
  value: string | null | undefined,
): BlockItemAddress | undefined {
  const at = value?.lastIndexOf(":") ?? -1;
  if (!value || at < 1) return undefined;
  const index = value.slice(at + 1);
  return INDEX_PATTERN.test(index)
    ? { option: value.slice(0, at), index: Number(index) }
    : undefined;
}

/** Whether two addresses name the same item. */
export function sameBlockItem(
  left: BlockItemAddress | undefined,
  right: BlockItemAddress | undefined,
): boolean {
  return left?.option === right?.option && left?.index === right?.index;
}
