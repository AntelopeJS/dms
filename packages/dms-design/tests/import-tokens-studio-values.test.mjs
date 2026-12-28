import assert from "node:assert/strict";
import test from "node:test";
import { applyImport, importTokensStudio } from "../dist/index.js";
import { fixtureText } from "./helpers/designs.mjs";

const LEGACY = fixtureText("imports/tokens-studio/transformer-legacy.json");

/** @param {Record<string, Record<string, unknown>>} sets */
const importSets = (sets) => {
  const { rows, leftovers } = importTokensStudio(JSON.stringify(sets));
  return {
    css: Object.fromEntries(
      rows.map(({ id, values: { base } }) => [
        id,
        base?.kind === "literal" ? base.css : base?.kind,
      ]),
    ),
    left: leftovers.map(({ source, kind, reason }) => ({
      source,
      kind,
      reason,
    })),
  };
};

/**
 * @param {string} type
 * @param {Record<string, unknown>} values
 */
const tokensOf = (type, values) =>
  Object.fromEntries(
    Object.entries(values).map(([name, value]) => [
      name,
      { $type: type, $value: value },
    ]),
  );

await test("a duration and an easing curve are tokens, as text or in their DTCG form, and one that does not read is left out as invalid; an import that calls them composites drops every motion token and fails it", () => {
  const { css, left } = importSets({
    core: {
      ...tokensOf("duration", {
        fast: { value: 150, unit: "ms" },
        slow: "0.4s",
        same: "{fast}",
        bare: "150",
      }),
      ...tokensOf("cubicBezier", {
        ease: [0.4, 0, 0.2, 1],
        text: "cubic-bezier(0.4, 0, 1, 1)",
        read: ["{x}", 0, "{x}", 1],
        wide: [1.4, 0, 0.2, 1],
      }),
      ...tokensOf("number", { x: "0.3" }),
    },
  });
  assert.deepEqual(css, {
    fast: "150ms",
    slow: "0.4s",
    same: "alias",
    ease: "cubic-bezier(0.4, 0, 0.2, 1)",
    text: "cubic-bezier(0.4, 0, 1, 1)",
    read: "cubic-bezier(0.3, 0, 0.3, 1)",
    x: "0.3",
  });
  assert.deepEqual(
    left.map(({ source, kind }) => [source, kind]),
    [
      ["core: bare", "invalid"],
      ["core: wide", "invalid"],
    ],
  );
});

await test("two sets that give one path a value keep the last set's, as references do, and the first is left out with its set; an import that replaces it in silence fails it", () => {
  const { rows, leftovers } = importTokensStudio(
    JSON.stringify({
      brandA: tokensOf("dimension", { gap: "4px", inset: "{gap}" }),
      brandB: tokensOf("dimension", { gap: "8px" }),
      dark: tokensOf("dimension", { gap: "2px" }),
    }),
  );
  assert.deepEqual(
    rows.map(({ id, values }) => [id, Object.keys(values)]),
    [
      ["gap", ["base", "dark"]],
      ["inset", ["base"]],
    ],
  );
  const gap = rows[0]?.values.base;
  assert.equal(gap?.kind === "literal" ? gap.css : "", "8px");
  assert.deepEqual(leftovers, [
    {
      source: "gap",
      mode: "brandA",
      kind: "invalid",
      reason: "brandB gives the same token a value, which the import keeps",
    },
  ]);
});

await test("math on numbers is evaluated with or without a reference, a percentage counting as its fraction, and text that is no math stays invalid; an import that evaluates only what a reference expanded refuses 2 * 3 and fails it", () => {
  const { css, left } = importSets({
    core: {
      ...tokensOf("number", {
        six: "2 * 3",
        minus: "-2",
        pair: "2 3",
      }),
      ...tokensOf("opacity", {
        half: "50%",
        double: "{half} * 2",
        quarter: "50% / 2",
      }),
      ...tokensOf("fontWeights", { strong: "400 + 200" }),
      ...tokensOf("fontFamilies", { agent: "007" }),
    },
  });
  assert.deepEqual(css, {
    six: "6",
    minus: "-2",
    half: "0.5",
    double: "1",
    quarter: "0.25",
    strong: "600",
    agent: '"007", sans-serif',
  });
  assert.deepEqual(
    left.map(({ source }) => source),
    ["core: pair"],
  );
});

await test("a color with a modifier in the pre-release shape, $extensions.modify, is left out like the current one; an import that reads only studio.tokens takes the plain gray.500 for the darkened color and fails it", () => {
  const { rows, leftovers } = importTokensStudio(LEGACY);
  assert.ok(!rows.some(({ id }) => id === "theme.backgroundDark"));
  assert.equal(
    leftovers.find(
      ({ source }) => source === "themes/dark: theme.backgroundDark",
    )?.kind,
    "formula",
  );
});

await test("a length outside px and rem says its unit, and math that gives no length says why; an import that calls 1.5em a function and 1rem + 4px a multi-value fails it", () => {
  const { left } = importSets({
    core: tokensOf("dimension", {
      rem: "1rem",
      em: "1.5em",
      vh: "10vh",
      scaled: "{em} * 2",
      share: "50% * 2",
      mixed: "{rem} + 4px",
      tight: "1rem+4px",
      square: "4px * 4px",
      pair: "4px 8px",
      call: "roundTo(4px)",
    }),
  });
  const unit = "outside DTCG's px and rem";
  const pair = "a multi-value, which DTCG has no form for";
  assert.deepEqual(
    left.map(({ source, kind, reason }) => [source.slice(6), kind, reason]),
    [
      ["em", "unit", `a length in em, ${unit}`],
      ["vh", "unit", `a length in vh, ${unit}`],
      ["scaled", "unit", `a length in em, ${unit}`],
      ["share", "unit", `a percentage, ${unit}`],
      ["mixed", "invalid", "math that mixes rem and px, which gives no length"],
      ["tight", "invalid", "math that mixes rem and px, which gives no length"],
      ["square", "invalid", "math whose result is no length"],
      ["pair", "invalid", pair],
      [
        "call",
        "formula",
        "roundTo(4px): a Tokens Studio function, not a value",
      ],
    ],
  );
});

await test("a number too large for a double and a negative blur are left out, so the rest of the import applies; an import that keeps Infinitypx or a blur of -4px has the whole design refused and fails it", () => {
  const proposal = importTokensStudio(
    JSON.stringify({
      core: {
        ...tokensOf("dimension", { gap: "4px", huge: "1e400px" }),
        ...tokensOf("duration", { fast: `${"9".repeat(400)}ms` }),
        ...tokensOf("boxShadow", {
          soft: { x: "0", y: "1", blur: "-4", spread: "0", color: "#000000" },
          text: "0 1px -4px #000000",
          inner: { x: "0", y: "1", blur: "4", spread: "-2", color: "#000000" },
        }),
      },
    }),
  );
  assert.deepEqual(
    proposal.rows.map(({ id }) => id),
    ["gap", "inner"],
  );
  assert.doesNotThrow(() => applyImport(proposal));
});

await test("a value of 100,000 digits is left out at once; a reader that tries a number at each digit of the run takes minutes and fails it", () => {
  const digits = `${"1".repeat(100_000)}x`;
  const start = performance.now();
  const { left } = importSets({
    core: {
      ...tokensOf("number", { count: digits }),
      ...tokensOf("dimension", { size: digits }),
    },
  });
  assert.equal(left.length, 2);
  assert.ok(performance.now() - start < 5000);
});
