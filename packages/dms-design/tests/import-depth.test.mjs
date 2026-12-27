import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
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
  assert.match(leftoverOf(looping, "global: c")?.reason ?? "", /loop/u);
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

/** @param {{ leaf: string, times: number, tokens: number, body: string }} source */
const importInSmallHeap = ({ leaf, times, tokens, body }) => {
  const script = `
    const { importTokensStudio } = await import(${JSON.stringify(new URL("../dist/index.js", import.meta.url).href)});
    const global = { L: { value: "1" + ${JSON.stringify(leaf)}.repeat(${times}), type: "spacing" } };
    for (let index = 0; index < ${tokens}; index++)
      global["t" + index] = { value: ${JSON.stringify(body)}, type: "spacing" };
    const proposal = importTokensStudio(JSON.stringify({ global }));
    console.log(proposal.rows.map((row) => row.id).join(","));
    for (const reason of new Set(proposal.leftovers.map((leftover) => leftover.kind + ": " + leftover.reason)))
      console.log(reason);`;
  const run = spawnSync(
    process.execPath,
    ["--max-old-space-size=128", "--input-type=module", "-e", script],
    { encoding: "utf8", timeout: 10_000 },
  );
  assert.equal(run.status, 0, `${run.signal ?? ""} ${run.stderr.slice(-400)}`);
  const [rows = "", ...reasons] = run.stdout.trimEnd().split("\n");
  return { rows, reasons };
};

await test("a Tokens Studio value whose references expand past 1024 characters is left out as a reference naming the limit, in bounded memory: a thousand values that each repeat a 100,000-character token 63 times, or one value that repeats a 9,000,000-character token 63 times; an importer that copies the token into each reference runs out of memory or string length and fails it", () => {
  for (const [times, tokens] of [
    [100_000, 1000],
    [9_000_000, 1],
  ]) {
    const result = importInSmallHeap({
      leaf: " ",
      times,
      tokens,
      body: "{L}".repeat(63),
    });
    assert.equal(result.rows, "L", String(times));
    assert.equal(result.reasons.length, 1, result.reasons.join("; "));
    assert.match(result.reasons[0], /^reference: .*1024/u);
  }
});

await test("a token many values reference is expanded once per import: forty thousand values that each reference one 400,000-character token import within 10 s; an importer that expands it again for every value, quadratic in the export's size, fails it", () => {
  const result = importInSmallHeap({
    leaf: " {",
    times: 200_000,
    tokens: 40_000,
    body: "{L} + 1",
  });
  assert.equal(result.rows, "");
  assert.ok(
    result.reasons.some((reason) => /^reference: .*1024/u.test(reason)),
    result.reasons.join("; "),
  );
});

await test("realistic Tokens Studio math stays well under the expansion limit: a modular type scale chained eight levels and a value combining three of its sizes with spacing evaluate; a limit that refuses ordinary math fails it", () => {
  /** @type {Record<string, { value: string, type: string }>} */
  const global = {
    base: { value: "16", type: "fontSizes" },
    ratio: { value: "1.25", type: "number" },
    space: { value: "4", type: "spacing" },
  };
  let previous = "base";
  for (let level = 1; level <= 8; level++) {
    global[`h${level}`] = {
      value: `{${previous}} * {ratio}`,
      type: "fontSizes",
    };
    previous = `h${level}`;
  }
  global.fluid = {
    value: "({h8} + {h7} + {h6}) / 3 + {space} * 4 - {space} * 2",
    type: "fontSizes",
  };
  const proposal = importTokensStudio(JSON.stringify({ global }));
  assert.deepEqual(proposal.leftovers, []);
  const fluid = proposal.rows.find((row) => row.id === "fluid")?.values.base;
  assert.equal(fluid?.kind, "literal");
  assert.ok(fluid.css.endsWith("px"), fluid.css);
});

await test("a source longer than 16,000,000 characters is refused with a DesignError naming the limit before it is parsed, Figma's files counted together, since an import holds about 40 to 75 bytes per character of a dense source; an importer that reads any length fails it", () => {
  const half = " ".repeat(8_000_001);
  const long = half + half;
  const imports = {
    "Tokens Studio": () => importTokensStudio(long),
    Tailwind: () => importTailwind(long),
    Figma: () =>
      importFigma([
        { name: "a.Light.json", text: half },
        { name: "a.Dark.json", text: half },
      ]),
    "DTCG export": () => importDtcg(long),
  };
  for (const [name, run] of Object.entries(imports)) {
    const issues = issuesOf(run);
    assert.ok(
      issues.some((issue) => issue.message.includes("16,000,000")),
      `${name}: ${issues.map((issue) => issue.message).join("; ")}`,
    );
  }
});

const IMPORT_MS = 3000;

/**
 * @param {string} css
 * @returns {number} The CPU milliseconds the import spends: a loaded host stretches wall time, not CPU time
 */
const importMs = (css) => {
  const started = process.cpuUsage();
  importTailwind(css);
  const { user, system } = process.cpuUsage(started);
  return (user + system) / 1000;
};

await test("arithmetic of 100,000 terms before 100,000 spaces imports in under 3 seconds; a reader that looks at the spaces again after each term takes about 20 and fails it", () => {
  const terms = `${"1+".repeat(100_000)}1${" ".repeat(100_000)}`;
  const elapsed = importMs(`@theme { --spacing-x: calc(${terms}); }`);
  assert.ok(elapsed < IMPORT_MS, `${elapsed} ms`);
});

await test("a run of 80,000 digits that ends in no unit imports in under 3 seconds, and 12, 12., 1.5 and .5 keep their value; a pattern that splits the digits every way takes about 25 and fails it", () => {
  const elapsed = importMs(`@theme { --spacing-x: ${"1".repeat(80_000)}x; }`);
  assert.ok(elapsed < IMPORT_MS, `${elapsed} ms`);
  const lengths = {
    a: "12px",
    b: "12.px",
    c: "1.5px",
    d: ".5px",
    e: "1.5e1px",
  };
  const css = Object.entries(lengths).map(
    ([id, text]) => `--spacing-${id}: ${text};`,
  );
  assert.deepEqual(
    importTailwind(`@theme { ${css.join(" ")} }`).rows.map(
      ({ values }) => values.base?.kind === "literal" && values.base.css,
    ),
    ["12px", "12px", "1.5px", "0.5px", "15px"],
  );
});

await test("a bare namespace variable declared 60,000 times imports in under 3 seconds, and is left out only when the namespace has a member; an import that searches every declaration for each takes about 40 and fails it", () => {
  const elapsed = importMs(`@theme { ${"--color: #ff0000;".repeat(60_000)} }`);
  assert.ok(elapsed < IMPORT_MS, `${elapsed} ms`);
  const ids = (/** @type {string} */ css) =>
    importTailwind(`@theme { ${css} }`).rows.map(({ id }) => id);
  assert.deepEqual(ids("--color: #ff0000; --colors-a: #ff0000;"), [
    "--color",
    "--colors-a",
  ]);
  assert.deepEqual(ids("--color: #ff0000; --color-a: #ff0000;"), ["--color-a"]);
});
