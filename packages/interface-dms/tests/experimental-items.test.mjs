import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import {
  experimentalItemList,
  experimentalItemsIn,
  experimentalItemsOf,
} from "./helpers/experimental-items.mjs";

const LIST = join(import.meta.dirname, "experimental-items.txt");
const SOURCES = join(import.meta.dirname, "..", "src");

/**
 * @param {string[]} found
 * @param {string[]} listed
 * @returns {{ untracked: string[], stale: string[] }} The tagged items the list lacks, and the listed items no tag backs.
 */
function compare(found, listed) {
  return {
    untracked: found.filter((item) => !listed.includes(item)),
    stale: listed.filter((item) => !found.includes(item)),
  };
}

await test("the @experimental tags of the sources are the checked-in list (fails a tag added or removed without the list)", () => {
  const listed = experimentalItemList(LIST);
  const { untracked, stale } = compare(experimentalItemsOf(SOURCES), listed);
  assert.deepEqual(
    { untracked, stale },
    { untracked: [], stale: [] },
    "Add the untracked items to, and remove the stale ones from, tests/experimental-items.txt",
  );
});

await test("the list is sorted and holds no item twice (fails a list kept by hand out of order)", () => {
  const listed = experimentalItemList(LIST);
  assert.deepEqual(listed, [...new Set(listed)].toSorted());
});

await test("reads a tag on a declaration, a variable, a member and a function, by qualified name (fails a reader that skips members or variables)", () => {
  const source = `
    /** @experimental */
    export interface Wide {
      /** @experimental */
      held?: string;
      steady?: string;
    }
    /** Notes.\n * @experimental */
    export const LIMITS = [1] as const;
    /** @experimental */
    export function reach() {}
    /** @experimental */
    export type Mode = "a" | "b";
    export class Holder {
      /** @experimental */
      public slot = 1;
    }
  `;
  assert.deepEqual(experimentalItemsIn(source).toSorted(), [
    "Holder.slot",
    "LIMITS",
    "Mode",
    "Wide",
    "Wide.held",
    "reach",
  ]);
});

await test("ignores the word in a plain comment, a string and an untagged member (fails a reader that matches the text)", () => {
  const source = `
    // @experimental
    export interface Steady {
      /** Not @experimental yet. */
      kept?: string;
      note: "@experimental";
    }
    export const NAME = "@experimental";
  `;
  assert.deepEqual(experimentalItemsIn(source), []);
});

await test("a tag the list lacks, and a listed item with no tag, are both reported (fails a comparison that checks one direction)", () => {
  assert.deepEqual(compare(["A", "B"], ["B", "C"]), {
    untracked: ["A"],
    stale: ["C"],
  });
});
