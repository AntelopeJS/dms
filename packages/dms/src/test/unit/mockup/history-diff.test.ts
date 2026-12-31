import { expect } from "chai";
import fc from "fast-check";
import {
  isJsonObject,
  type Json,
  jsonSchema,
  patchInPlace,
} from "../../../mockup";
import { diffJson } from "../../../mockup/history-diff";

/** A small random number source, so one seed always makes the same edits. */
function randomOf(seed: number): (below: number) => number {
  let state = seed >>> 0 || 1;
  return (below) => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state % Math.max(below, 1);
  };
}

/** `value` with a few edits a writer makes: an element added, removed or moved, a key added, removed or put elsewhere, a scalar changed. */
function edited(value: Json, seed: number, extra: Json): Json {
  const random = randomOf(seed);
  const edit = (node: Json, depth: number): Json => {
    if (Array.isArray(node)) {
      const items = node.map((item) =>
        random(3) === 0 ? edit(item, depth + 1) : item,
      );
      switch (random(4)) {
        case 0:
          items.splice(random(items.length + 1), 0, extra);
          break;
        case 1:
          items.splice(random(items.length), 1);
          break;
        case 2:
          items.push(...items.splice(0, random(items.length)));
          break;
        default:
      }
      return items;
    }
    if (isJsonObject(node)) {
      const entries = Object.entries(node).map(
        ([key, item]): [string, Json] => [
          key,
          random(3) === 0 ? edit(item, depth + 1) : item,
        ],
      );
      switch (random(4)) {
        case 0:
          entries.splice(random(entries.length + 1), 0, [`k${depth}`, extra]);
          break;
        case 1:
          entries.splice(random(entries.length), 1);
          break;
        case 2:
          entries.push(...entries.splice(0, random(entries.length)));
          break;
        default:
      }
      return Object.fromEntries(entries);
    }
    return random(4) === 0 ? extra : node;
  };
  return edit(value, 0);
}

const document = fc
  .jsonValue({ maxDepth: 4 })
  .map((value): Json => jsonSchema.parse(value));

/** What applying the diff of `before` and `after` to a copy of `before` serialises as. */
function rebuilt(before: Json, after: Json): string {
  const patched = patchInPlace(
    structuredClone(before),
    diffJson(before, after),
  );
  if (!patched.ok) throw new Error(patched.message);
  return JSON.stringify(patched.document);
}

describe("[unit] mockup history: the change between two versions", function () {
  this.timeout(0);

  it("rebuilds any version from the one before it, keys in their order (fails when a patch loses a value, an array element or a key's place)", () => {
    fc.assert(
      fc.property(document, document, (before, after) => {
        expect(rebuilt(before, after)).to.equal(JSON.stringify(after));
      }),
      { numRuns: 500 },
    );
  });

  it("rebuilds a version a writer edited from the one before it (fails when an insert, a removal or a move in an array or an object shifts the wrong element)", () => {
    fc.assert(
      fc.property(document, fc.integer(), document, (before, seed, extra) => {
        const after = edited(before, seed, extra);
        expect(rebuilt(before, after)).to.equal(JSON.stringify(after));
      }),
      { numRuns: 1000 },
    );
  });

  it("adds a page inserted among forty as one operation, the others left in place (fails when the pages after it are written again)", () => {
    const pages = Array.from({ length: 40 }, (_, index) => ({
      id: `p${index}`,
      title: `Page ${index}`,
    }));
    const inserted = [
      ...pages.slice(0, 12),
      { id: "new", title: "New" },
      ...pages.slice(12),
    ];

    expect(diffJson({ pages }, { pages: inserted })).to.deep.equal([
      { op: "add", path: "/pages/12", value: { id: "new", title: "New" } },
    ]);
  });
});
