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

await test("tests/experimental-items.txt is the sorted, deduplicated list of @experimental tags in the sources", () => {
  assert.deepEqual(
    experimentalItemList(LIST),
    [...new Set(experimentalItemsOf(SOURCES))].toSorted(),
    "Add the untracked items to, and remove the stale ones from, tests/experimental-items.txt",
  );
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
    /** @experimental */
    export enum Stage {
      /** @experimental */
      Draft = "draft",
      Live = "live",
    }
  `;
  assert.deepEqual(experimentalItemsIn(source).toSorted(), [
    "Holder.slot",
    "LIMITS",
    "Mode",
    "Stage",
    "Stage.Draft",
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
