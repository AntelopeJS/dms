import { type Json, type JsonObject, jsonPointer } from "./json";
import type { PatchOperation } from "./json-patch";

/** Past this many cells, two arrays are paired position by position instead of by their longest common run. */
const MAX_LCS_CELLS = 1_000_000;

function isObject(value: Json): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The RFC 6902 operations that turn `before` into `after`, keys in the order
 * `after` has them: `patchInPlace` of them on a copy of `before` gives a value
 * that serialises as `after` does. An array keeps the elements the two share
 * in their longest common run and patches the others in place; an object key
 * that `after` holds later than `before` moves onto itself, which takes it to
 * the end of its object without its value.
 */
export function diffJson(before: Json, after: Json): PatchOperation[] {
  const operations: PatchOperation[] = [];
  diffAt([], before, after, operations);
  return operations;
}

function diffAt(
  path: readonly PropertyKey[],
  before: Json,
  after: Json,
  operations: PatchOperation[],
): void {
  if (isObject(before) && isObject(after)) {
    diffObject(path, before, after, operations);
  } else if (Array.isArray(before) && Array.isArray(after)) {
    diffArray(path, before, after, operations);
  } else if (before !== after) {
    operations.push({ op: "replace", path: jsonPointer(path), value: after });
  }
}

function diffObject(
  path: readonly PropertyKey[],
  before: JsonObject,
  after: JsonObject,
  operations: PatchOperation[],
): void {
  const beforeKeys = Object.keys(before);
  const afterKeys = Object.keys(after);
  for (const key of beforeKeys) {
    if (!Object.hasOwn(after, key)) {
      operations.push({ op: "remove", path: jsonPointer([...path, key]) });
    }
  }
  const kept = beforeKeys.filter((key) => Object.hasOwn(after, key));
  let prefix = 0;
  while (prefix < kept.length && kept[prefix] === afterKeys[prefix]) {
    prefix += 1;
  }
  for (const key of afterKeys.slice(prefix)) {
    const pointer = jsonPointer([...path, key]);
    operations.push(
      Object.hasOwn(before, key)
        ? { op: "move", from: pointer, path: pointer }
        : { op: "add", path: pointer, value: after[key] },
    );
  }
  for (const key of kept) {
    diffAt([...path, key], before[key], after[key], operations);
  }
}

/** Which elements of `before` and `after`, by index, the longest common run of equal `keys` pairs up. */
function commonRun(
  before: readonly string[],
  after: readonly string[],
): Array<[number, number]> {
  const columns = after.length + 1;
  const lengths = new Uint32Array((before.length + 1) * columns);
  for (let row = before.length - 1; row >= 0; row -= 1) {
    for (let column = after.length - 1; column >= 0; column -= 1) {
      const cell = row * columns + column;
      lengths[cell] =
        before[row] === after[column]
          ? lengths[cell + columns + 1] + 1
          : Math.max(lengths[cell + columns], lengths[cell + 1]);
    }
  }
  const pairs: Array<[number, number]> = [];
  let row = 0;
  let column = 0;
  while (row < before.length && column < after.length) {
    if (before[row] === after[column]) {
      pairs.push([row, column]);
      row += 1;
      column += 1;
    } else if (
      lengths[(row + 1) * columns + column] >=
      lengths[row * columns + column + 1]
    ) {
      row += 1;
    } else {
      column += 1;
    }
  }
  return pairs;
}

function diffArray(
  path: readonly PropertyKey[],
  before: Json[],
  after: Json[],
  operations: PatchOperation[],
): void {
  const beforeKeys = before.map((item) => JSON.stringify(item));
  const afterKeys = after.map((item) => JSON.stringify(item));
  let start = 0;
  while (
    start < before.length &&
    start < after.length &&
    beforeKeys[start] === afterKeys[start]
  ) {
    start += 1;
  }
  let beforeEnd = before.length;
  let afterEnd = after.length;
  while (
    beforeEnd > start &&
    afterEnd > start &&
    beforeKeys[beforeEnd - 1] === afterKeys[afterEnd - 1]
  ) {
    beforeEnd -= 1;
    afterEnd -= 1;
  }
  const middleBefore = beforeKeys.slice(start, beforeEnd);
  const middleAfter = afterKeys.slice(start, afterEnd);
  const pairs =
    middleBefore.length * middleAfter.length <= MAX_LCS_CELLS
      ? commonRun(middleBefore, middleAfter)
      : [];
  let index = start;
  let row = start;
  let column = start;
  const closeGap = (rowEnd: number, columnEnd: number): void => {
    while (row < rowEnd && column < columnEnd) {
      diffAt([...path, index], before[row], after[column], operations);
      index += 1;
      row += 1;
      column += 1;
    }
    for (; row < rowEnd; row += 1) {
      operations.push({ op: "remove", path: jsonPointer([...path, index]) });
    }
    for (; column < columnEnd; column += 1) {
      operations.push({
        op: "add",
        path: jsonPointer([...path, index]),
        value: after[column],
      });
      index += 1;
    }
  };
  for (const [pairedRow, pairedColumn] of pairs) {
    closeGap(start + pairedRow, start + pairedColumn);
    index += 1;
    row += 1;
    column += 1;
  }
  closeGap(beforeEnd, afterEnd);
}
