import assert from "node:assert/strict";
import test from "node:test";
import { compileDesign } from "../dist/index.js";
import {
  designOf,
  issuesOf,
  number,
  resolverIssues,
  srgb,
  tokensDesign,
} from "./helpers/designs.mjs";

const JSON_DEPTH = "nests more than 64 levels deep, the most a design file may";
const REFERENCE_DEPTH =
  "is more than 64 references deep: a chain of references holds at most 64";
const SOURCE_COUNT =
  "takes the resolver document past 10000 sources, the most it may expand to";
const TOKEN_COUNT =
  "expands to more than 200000 tokens and groups, the most a resolver document may";
const ALIAS_DEPTH =
  "is more than 64 aliases deep: a chain of aliases holds at most 64";
const SHADOW_LAYERS =
  "has more than 64 layers, those of the shadows it references included: a shadow holds at most 64";

/**
 * @param {number} depth
 */
const nestedGroups = (depth) =>
  `${'{"group":'.repeat(depth)}{"$type":"number","$value":1}${"}".repeat(depth)}`;

/**
 * @param {number} length
 * @param {(index: number) => object} link
 * @param {object} end
 * @returns {Record<string, object>}
 */
const chain = (length, link, end) => ({
  ...Object.fromEntries(
    Array.from({ length }, (_, index) => [`n${index}`, link(index + 1)]),
  ),
  [`n${length}`]: end,
});

await test("a design file that nests deeper than 64 levels is refused before it is read, a token file and a resolver document alike; a reader that recurses until the stack overflows fails it", () => {
  const tokens = issuesOf(() =>
    designOf({
      "theme.json": { resolver: "design.resolver.json" },
      "design.resolver.json": {
        version: "2025.10",
        sets: { base: { sources: [{ $ref: "deep.tokens.json" }] } },
        resolutionOrder: [{ $ref: "#/sets/base" }],
      },
      "deep.tokens.json": nestedGroups(3000),
    }),
  );
  assert.deepEqual(tokens, [{ file: "deep.tokens.json", message: JSON_DEPTH }]);
  const resolver = issuesOf(() =>
    designOf({
      "theme.json": { resolver: "design.resolver.json" },
      "design.resolver.json": `{"version":"2025.10","sets":{"base":{"sources":[${nestedGroups(3000)}]}},"resolutionOrder":[{"$ref":"#/sets/base"}]}`,
    }),
  );
  assert.deepEqual(resolver, [
    { file: "design.resolver.json", message: JSON_DEPTH },
  ]);
});

await test("a chain of more than 64 references, aliases in $defs or sets that reference the next one, is refused where it passes the bound; a reader that recurses until the stack overflows fails it", () => {
  const aliases = resolverIssues({
    version: "2025.10",
    $defs: chain(5000, (next) => ({ $ref: `#/$defs/n${next}` }), {
      ink: number(1),
    }),
    sets: { base: { sources: [{ $ref: "#/$defs/n0" }] } },
    resolutionOrder: [{ $ref: "#/sets/base" }],
  });
  assert.ok(aliases.length > 0);
  assert.ok(aliases.every(({ message }) => message === REFERENCE_DEPTH));
  const sets = resolverIssues({
    version: "2025.10",
    sets: chain(5000, (next) => ({ sources: [{ $ref: `#/sets/n${next}` }] }), {
      sources: [{ ink: number(1) }],
    }),
    resolutionOrder: [{ $ref: "#/sets/n0" }],
  });
  assert.ok(sets.some(({ message }) => message === REFERENCE_DEPTH));
});

await test("sets that reference the next one twice expand past 10000 sources and are refused once; a reader that expands them for seconds fails it", () => {
  const issues = resolverIssues({
    version: "2025.10",
    sets: chain(
      20,
      (next) => ({
        sources: [{ $ref: `#/sets/n${next}` }, { $ref: `#/sets/n${next}` }],
      }),
      { sources: [{ ink: number(1) }] },
    ),
    resolutionOrder: [{ $ref: "#/sets/n0" }],
  });
  assert.deepEqual(
    issues.map(({ message }) => message),
    [SOURCE_COUNT],
  );
});

await test("a chain of more than 64 token aliases is refused where it passes the bound; a resolver that recurses until the stack overflows fails it", () => {
  const issues = issuesOf(() =>
    compileDesign([
      tokensDesign({
        base: {
          $type: "number",
          ...chain(5000, (next) => ({ $value: `{n${next}}` }), { $value: 1 }),
        },
      }),
    ]),
  );
  assert.ok(issues.length > 0);
  assert.ok(issues.every(({ message }) => message === ALIAS_DEPTH));
});

/**
 * @param {number} aliases
 * @param {"first" | "last"} literal
 * @returns {Record<string, object>}
 */
const aliasChain = (aliases, literal) =>
  Object.fromEntries(
    Array.from({ length: aliases + 1 }, (_, index) => {
      const end = literal === "first" ? 0 : aliases;
      const next = literal === "first" ? index - 1 : index + 1;
      return [
        `n${index}`,
        index === end ? { $value: 1 } : { $value: `{n${next}}` },
      ];
    }),
  );

await test("a chain of token aliases holds 64 and refuses 65 or 5000 whichever end the resolver reaches first; a bound that counts only the aliases still being resolved, so a chain resolved from its literal end grows without limit, fails it", () => {
  for (const literal of /** @type {const} */ (["first", "last"])) {
    const compile = (/** @type {number} */ aliases) => () =>
      compileDesign([
        tokensDesign({
          base: { $type: "number", ...aliasChain(aliases, literal) },
        }),
      ]);
    assert.doesNotThrow(compile(64), `64 aliases, literal ${literal}`);
    for (const aliases of [65, 5000]) {
      const issues = issuesOf(compile(aliases));
      assert.ok(issues.length > 0, `${aliases} aliases, literal ${literal}`);
      assert.ok(issues.every(({ message }) => message === ALIAS_DEPTH));
    }
  }
});

await test("a design file nested 100,000 levels gets the nesting problem, a token file and a resolver document alike; a reader that counts the levels only after JSON.parse, whose stack overflows first, fails it", () => {
  const deep = nestedGroups(100_000);
  const tokens = issuesOf(() =>
    designOf({
      "theme.json": { resolver: "design.resolver.json" },
      "design.resolver.json": {
        version: "2025.10",
        sets: { base: { sources: [{ $ref: "deep.tokens.json" }] } },
        resolutionOrder: [{ $ref: "#/sets/base" }],
      },
      "deep.tokens.json": deep,
    }),
  );
  assert.deepEqual(tokens, [{ file: "deep.tokens.json", message: JSON_DEPTH }]);
  const resolver = issuesOf(() =>
    designOf({
      "theme.json": { resolver: "design.resolver.json" },
      "design.resolver.json": `{"version":"2025.10","sets":{"base":{"sources":[${deep}]}},"resolutionOrder":[{"$ref":"#/sets/base"}]}`,
    }),
  );
  assert.deepEqual(resolver, [
    { file: "design.resolver.json", message: JSON_DEPTH },
  ]);
});

await test("a design file nests 64 levels and not 65, counted on its text, where brackets inside strings and escaped quotes do not count; a counter that counts the brackets of a string, or ends a string at an escaped quote, fails it", () => {
  const tokensAt = (/** @type {string} */ text) => () =>
    designOf({
      "theme.json": { resolver: "design.resolver.json" },
      "design.resolver.json": {
        version: "2025.10",
        sets: { base: { sources: [{ $ref: "base.tokens.json" }] } },
        resolutionOrder: [{ $ref: "#/sets/base" }],
      },
      "base.tokens.json": text,
    });
  const brackets =
    '"$description":"\\"{{{{[[[[\\"","$type":"number","$value":1';
  const nested = (/** @type {number} */ levels) =>
    `${'{"g":'.repeat(levels - 1)}{${brackets}}${"}".repeat(levels - 1)}`;
  assert.doesNotThrow(tokensAt(nested(64)));
  assert.deepEqual(issuesOf(tokensAt(nested(65))), [
    { file: "base.tokens.json", message: JSON_DEPTH },
  ]);
});

await test("a shadow holds 64 layers, those of the shadows it references counted, and is refused past that; a resolver that lets each shadow double the one before it fills the memory and fails it", () => {
  const px = (/** @type {number} */ value) => ({ value, unit: "px" });
  const layer = {
    color: srgb("#000000"),
    offsetX: px(0),
    offsetY: px(1),
    blur: px(2),
    spread: px(0),
  };
  const doubled = (/** @type {number} */ times) => () =>
    compileDesign([
      tokensDesign({
        base: {
          $type: "shadow",
          s0: { $value: [layer] },
          ...Object.fromEntries(
            Array.from({ length: times }, (_, index) => [
              `s${index + 1}`,
              { $value: [`{s${index}}`, `{s${index}}`] },
            ]),
          ),
        },
      }),
    ]);
  assert.doesNotThrow(doubled(6));
  assert.deepEqual(issuesOf(doubled(7)), [
    { file: "base.tokens.json", path: "s7", message: SHADOW_LAYERS },
  ]);
});

await test("sources that reference one file again and again expand to 200,000 tokens and groups, and are refused once past that; a reader that counts the references alone, and keeps ten million tokens, fails it", () => {
  const thousand = Object.fromEntries(
    Array.from({ length: 1000 }, (_, index) => [`t${index}`, { $value: 1 }]),
  );
  const repeated = (/** @type {number} */ times) => () =>
    designOf({
      "theme.json": { resolver: "design.resolver.json" },
      "design.resolver.json": {
        version: "2025.10",
        sets: {},
        resolutionOrder: [
          {
            type: "set",
            name: "base",
            sources: Array.from({ length: times }, () => ({
              $ref: "base.tokens.json",
            })),
          },
        ],
      },
      "base.tokens.json": { $type: "number", ...thousand },
    });
  assert.doesNotThrow(repeated(200));
  for (const times of [201, 1000])
    assert.deepEqual(issuesOf(repeated(times)), [
      {
        file: "design.resolver.json",
        message: TOKEN_COUNT,
      },
    ]);
});

await test("a document at the limits passes when its tokens sit in declared sets and contexts, one set reading another: 10,000 sources and 200,000 tokens, each counted once; a reader that counts a set again when it checks what the document declares halves both limits and fails it", () => {
  const thousand = Object.fromEntries(
    Array.from({ length: 1000 }, (_, index) => [`t${index}`, { $value: 1 }]),
  );
  /**
   * @param {number} times
   * @param {object} tokens
   */
  const declared = (times, tokens) => () =>
    designOf({
      "theme.json": { resolver: "design.resolver.json" },
      "design.resolver.json": {
        version: "2025.10",
        sets: {
          inner: {
            sources: Array.from({ length: times }, () => ({
              $ref: "base.tokens.json",
            })),
          },
          outer: { sources: [{ $ref: "#/sets/inner" }] },
        },
        modifiers: {
          theme: {
            contexts: {
              light: Array.from({ length: times }, () => ({
                $ref: "base.tokens.json",
              })),
              dark: [],
            },
          },
        },
        resolutionOrder: [
          { $ref: "#/sets/outer" },
          { $ref: "#/modifiers/theme" },
        ],
      },
      "base.tokens.json": { $type: "number", ...tokens },
    });
  assert.doesNotThrow(declared(100, thousand));
  assert.deepEqual(
    issuesOf(declared(101, thousand)).map(({ message }) => message),
    [TOKEN_COUNT],
  );
  assert.doesNotThrow(declared(4999, {}));
  assert.deepEqual(
    issuesOf(declared(5000, {})).map(({ message }) => message),
    [SOURCE_COUNT],
  );
});
