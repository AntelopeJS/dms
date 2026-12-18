/** The item at `index` of a list the caller built to hold it; a `RangeError` when it does not. */
export function itemAt<T>(list: readonly T[], index: number): T {
  const item = list[index];
  if (item === undefined) throw new RangeError(`No item at ${index}.`);
  return item;
}
