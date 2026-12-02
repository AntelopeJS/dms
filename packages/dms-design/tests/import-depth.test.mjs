import assert from "node:assert/strict";
import test from "node:test";
import {
  applyImport,
  DesignError,
  importDtcg,
  importFigma,
  importTailwind,
  importTokensStudio,
} from "../dist/index.js";
import { issuesOf } from "./helpers/designs.mjs";

/** @param {number} levels */
const nested = (levels) => {
  let json = '{"$type":"color","$value":"#000000"}';
  for (let level = 0; level < levels; level++) json = `{"g":${json}}`;
  return json;
};

/** @param {number} levels */
const nestedCss = (levels) =>
  `${"@media (min-width: 1px) {".repeat(levels)}:root { --color-a: #fff; }${"}".repeat(levels)}`;

const IMPORTS = {
  "Tokens Studio": (/** @type {string} */ text) => importTokensStudio(text),
  Figma: (/** @type {string} */ text) =>
    importFigma([{ name: "deep.json", text }]),
  "DTCG export": (/** @type {string} */ text) => importDtcg(text),
};

await test("a JSON source nested deeper than 64 levels is refused with a DesignError that names the limit, never a stack overflow; an importer that walks it by recursion fails it", () => {
  for (const [name, run] of Object.entries(IMPORTS)) {
    for (const levels of [65, 5000]) {
      const issues = issuesOf(() => run(nested(levels)));
      assert.ok(
        issues.some((issue) => issue.message.includes("64")),
        `${name} at ${levels}: ${issues.map((issue) => issue.message).join("; ")}`,
      );
    }
  }
});

await test("a CSS theme nested deeper than 64 rules is refused with a DesignError that names the limit; an importer that visits it by recursion fails it", () => {
  for (const levels of [65, 5000]) {
    const issues = issuesOf(() => importTailwind(nestedCss(levels)));
    assert.ok(
      issues.some((issue) => issue.message.includes("64")),
      String(levels),
    );
  }
});

await test("sources nested within the limit import as before; a limit that refuses ordinary nesting fails it", () => {
  assert.equal(importTokensStudio(nested(20)).rows.length, 1);
  assert.equal(
    importFigma([{ name: "ok.json", text: nested(20) }]).rows.length,
    1,
  );
  assert.equal(importTailwind(nestedCss(3)).rows.length, 1);
  assert.doesNotThrow(() => importTailwind(nestedCss(3)));
  assert.ok(new DesignError([]) instanceof Error);
});

await test("an alias resolves through 64 aliases at most: past that, the value is left out as a reference naming the limit, so a long or looping chain costs no more than that; an importer that follows a chain of a thousand aliases to its end fails it", () => {
  /** @type {Record<string, { $type: string, $value: string }>} */
  const core = { a0: { $type: "color", $value: "#000000" } };
  for (let index = 1; index <= 1000; index++)
    core[`a${index}`] = { $type: "color", $value: `{a${index - 1}}` };
  const proposal = importTokensStudio(JSON.stringify({ core }));
  assert.equal(proposal.rows.length, 65);
  const chained = proposal.leftovers.filter(
    (leftover) => leftover.kind === "reference",
  );
  assert.equal(chained.length, 936);
  assert.ok(chained.every((leftover) => leftover.reason.includes("64")));
  assert.doesNotThrow(() => applyImport(proposal));
});
