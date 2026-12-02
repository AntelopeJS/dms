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

await test("a JSON source nested deeper than 64 levels is refused with a DesignError that names the limit, never a stack overflow, and invalid JSON says so once; an importer that walks it by recursion, or calls a depth refusal invalid JSON, fails it", () => {
  for (const [name, run] of Object.entries(IMPORTS)) {
    for (const levels of [65, 5000]) {
      const issues = issuesOf(() => run(nested(levels)));
      assert.ok(
        issues.some(
          (issue) =>
            issue.message.includes("64") &&
            !issue.message.includes("not valid JSON"),
        ),
        `${name} at ${levels}: ${issues.map((issue) => issue.message).join("; ")}`,
      );
    }
    assert.deepEqual(
      issuesOf(() => run('{"a":')).map((issue) => issue.message),
      ["is not valid JSON: Unexpected end of JSON input"],
      name,
    );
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

/** @param {import("../dist/index.js").ImportProposal} proposal @param {string} source */
const leftoverOf = (proposal, source) =>
  proposal.leftovers.find((leftover) => leftover.source === source);

/** @param {number} levels @param {string} inner */
const parenthesized = (levels, inner) =>
  `${"(".repeat(levels)}${inner}${")".repeat(levels)}`;

await test("arithmetic nested deeper than 64 parentheses or minus signs is left out with a reason naming the limit, never a stack overflow; a parser that recurses once per level fails it", () => {
  const tailwind = [
    `calc(${parenthesized(5000, "2")})`,
    `calc(${parenthesized(20000, "2")})`,
    `calc(${"- ".repeat(20000)}2)`,
    `calc(${parenthesized(65, "2")})`,
  ];
  for (const value of tailwind) {
    const proposal = importTailwind(`@theme { --spacing-x: ${value}; }`);
    assert.equal(proposal.rows.length, 0, value.slice(0, 20));
    assert.match(leftoverOf(proposal, "--spacing-x")?.reason ?? "", /64/u);
  }
  for (const levels of [65, 20000]) {
    const proposal = importTokensStudio(
      JSON.stringify({
        global: {
          a: { value: "4", type: "spacing" },
          b: { value: parenthesized(levels, "{a} * 2"), type: "spacing" },
        },
      }),
    );
    assert.deepEqual(
      proposal.rows.map((row) => row.id),
      ["a"],
    );
    assert.match(leftoverOf(proposal, "global: b")?.reason ?? "", /64/u);
  }
});

await test("arithmetic within 64 levels is still evaluated; a bound that refuses ordinary nesting fails it", () => {
  const tailwind = importTailwind(
    `@theme { --spacing-x: calc(${parenthesized(60, "- - 2 * 3")}); }`,
  );
  assert.deepEqual(tailwind.rows[0]?.values.base, {
    kind: "literal",
    value: { type: "number", value: 6 },
    css: "6",
  });
  const studio = importTokensStudio(
    JSON.stringify({
      global: {
        a: { value: "4", type: "spacing" },
        b: { value: parenthesized(60, "{a} * 2"), type: "spacing" },
      },
    }),
  );
  assert.equal(
    studio.rows.find((row) => row.id === "b")?.values.base?.css,
    "8px",
  );
});

/** @param {number} fan @param {number} levels */
const fannedOut = (fan, levels) => {
  /** @type {Record<string, { value: string, type: string }>} */
  const global = { a0: { value: "1", type: "spacing" } };
  for (let level = 1; level <= levels; level++)
    global[`a${level}`] = {
      value: Array.from({ length: fan }, () => `{a${level - 1}}`).join(" + "),
      type: "spacing",
    };
  return importTokensStudio(JSON.stringify({ global }));
};

await test("a Tokens Studio value that expands through more than 64 references is left out with a reason naming the limit, so references that fan out cost no more than that; an importer that expands every reference of every level fails it", () => {
  const within = fannedOut(2, 5);
  assert.equal(
    within.rows.find((row) => row.id === "a5")?.values.base?.css,
    "32px",
  );
  const past = fannedOut(2, 6);
  assert.equal(
    past.rows.find((row) => row.id === "a6"),
    undefined,
  );
  assert.match(leftoverOf(past, "global: a6")?.reason ?? "", /64/u);
  const wide = fannedOut(4, 12);
  for (let level = 4; level <= 12; level++)
    assert.match(leftoverOf(wide, `global: a${level}`)?.reason ?? "", /64/u);
  const looping = importTokensStudio(
    JSON.stringify({ global: { c: { value: "{c} + 1", type: "spacing" } } }),
  );
  assert.match(leftoverOf(looping, "global: c")?.reason ?? "", /64/u);
});

await test("applying a proposal whose token target is more than 64 names deep is refused with a DesignError naming the limit, never a stack overflow; a writer that builds the token tree by recursion fails it", () => {
  const proposal = importTailwind("@theme { --spacing-x: 4px; }");
  for (const names of [65, 20000]) {
    const path = Array.from({ length: names }, () => "a").join(".");
    const edited = {
      ...proposal,
      rows: proposal.rows.map((row) => ({
        ...row,
        target: { kind: "token", path },
      })),
    };
    const issues = issuesOf(() => applyImport(edited));
    assert.ok(
      issues.some((issue) => issue.message.includes("64")),
      `${names}: ${issues.map((issue) => issue.message).join("; ")}`,
    );
  }
});
