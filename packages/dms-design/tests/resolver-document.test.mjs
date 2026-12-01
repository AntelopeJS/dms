import assert from "node:assert/strict";
import test from "node:test";
import { designOf, issuesOf, sorted } from "./helpers/designs.mjs";

const RESOLVER = {
  version: "2025.10",
  sets: { base: { sources: [{ $ref: "base.tokens.json" }] } },
  resolutionOrder: [{ $ref: "#/sets/base" }],
};

/**
 * @param {object} resolver
 */
const resolverIssues = (resolver) =>
  issuesOf(() =>
    designOf({
      "theme.json": { resolver: "design.resolver.json" },
      "design.resolver.json": resolver,
      "base.tokens.json": {},
    }),
  );

await test("the resolver accepts only the theme and contrast modifiers, each with exactly its contexts; a reader that resolves another axis at its default fails it", () => {
  const density = resolverIssues({
    ...RESOLVER,
    modifiers: { density: { contexts: { compact: [], regular: [] } } },
    resolutionOrder: [{ $ref: "#/sets/base" }, { $ref: "#/modifiers/density" }],
  });
  assert.deepEqual(
    density.map(({ path }) => path),
    ["modifiers.density"],
  );
  const partial = resolverIssues({
    ...RESOLVER,
    modifiers: { theme: { contexts: { light: [], sepia: [] } } },
    resolutionOrder: [{ $ref: "#/modifiers/theme" }],
  });
  assert.deepEqual(
    partial.map(({ path }) => path),
    ["modifiers.theme.contexts"],
  );
});

await test("the resolver refuses another version, inline steps, missing sets and references out of the folder; a reader that ignores them fails it", () => {
  assert.equal(
    resolverIssues({ ...RESOLVER, version: "2026.01" })[0]?.path,
    "version",
  );
  const issues = resolverIssues({
    ...RESOLVER,
    sets: { base: { sources: [{ $ref: "../outside.tokens.json" }] } },
    resolutionOrder: [
      { $ref: "#/sets/base" },
      { $ref: "#/sets/missing" },
      { name: "inline", type: "set", sources: [] },
    ],
  });
  assert.deepEqual(sorted(issues.map(({ path }) => path)), [
    "resolutionOrder.1",
    "resolutionOrder.2",
    "sets.base.sources.0",
  ]);
});

await test("a context or a set that references a set takes the set's sources in its place, as if they were written there; a reader that refuses the reference or skips the sources fails it", () => {
  const inline = { size: { $type: "number", $value: 4 } };
  /**
   * @param {object} all
   * @param {object[]} light
   */
  const designWith = (all, light) =>
    designOf({
      "theme.json": { resolver: "design.resolver.json" },
      "design.resolver.json": {
        version: "2025.10",
        sets: {
          base: { sources: [{ $ref: "base.tokens.json" }, inline] },
          all,
        },
        modifiers: { theme: { contexts: { light, dark: [] } } },
        resolutionOrder: [
          { $ref: "#/sets/all" },
          { $ref: "#/modifiers/theme" },
        ],
      },
      "base.tokens.json": { ink: { $type: "number", $value: 1 } },
      "extra.tokens.json": { extra: { $type: "number", $value: 2 } },
      "light.tokens.json": { ink: { $type: "number", $value: 3 } },
    });
  const referenced = designWith(
    { sources: [{ $ref: "#/sets/base" }, { $ref: "extra.tokens.json" }] },
    [{ $ref: "#/sets/base" }, { $ref: "light.tokens.json" }],
  );
  const written = designWith(
    {
      sources: [
        { $ref: "base.tokens.json" },
        inline,
        { $ref: "extra.tokens.json" },
      ],
    },
    [{ $ref: "base.tokens.json" }, inline, { $ref: "light.tokens.json" }],
  );
  assert.ok(referenced !== undefined && written !== undefined);
  assert.deepEqual(referenced.layers, written.layers);
  assert.deepEqual(referenced.files, written.files);
});

await test("a set that references itself, directly or through another set, is refused, while two sets may share a set; a reader that loops or takes a shared set for a cycle fails it", () => {
  const issues = resolverIssues({
    version: "2025.10",
    sets: {
      self: { sources: [{ $ref: "#/sets/self" }] },
      ping: { sources: [{ $ref: "#/sets/pong" }] },
      pong: { sources: [{ $ref: "#/sets/ping" }] },
    },
    resolutionOrder: [{ $ref: "#/sets/self" }, { $ref: "#/sets/ping" }],
  });
  assert.deepEqual(
    sorted(issues.map(({ path, message }) => `${path}: ${message}`)),
    [
      "sets.pong.sources.0: is part of a reference cycle: #/sets/ping -> #/sets/pong -> #/sets/ping",
      "sets.self.sources.0: is part of a reference cycle: #/sets/self -> #/sets/self",
    ],
  );
  const shared = designOf({
    "theme.json": { resolver: "design.resolver.json" },
    "design.resolver.json": {
      version: "2025.10",
      sets: {
        base: { sources: [{ $ref: "base.tokens.json" }] },
        left: { sources: [{ $ref: "#/sets/base" }] },
        right: { sources: [{ $ref: "#/sets/base" }] },
      },
      resolutionOrder: [{ $ref: "#/sets/left" }, { $ref: "#/sets/right" }],
    },
    "base.tokens.json": { ink: { $type: "number", $value: 1 } },
  });
  assert.equal(shared?.layers.length, 2);
});

/** @type {readonly [string, object][]} */
const REFUSED_SOURCES = [
  [
    "a modifier, which only resolutionOrder references",
    { $ref: "#/modifiers/theme" },
  ],
  ["a resolutionOrder item", { $ref: "#/resolutionOrder/0" }],
  [
    "$defs, which the resolver module leaves undefined",
    { $ref: "#/$defs/base" },
  ],
  ["a part of a set", { $ref: "#/sets/base/sources/0" }],
  ["a set that does not exist", { $ref: "#/sets/missing" }],
  ["a part of a token file", { $ref: "base.tokens.json#/size" }],
  ["a remote file", { $ref: "https://example.com/base.tokens.json" }],
  ["a file outside the folder", { $ref: "../base.tokens.json" }],
  ["a percent-encoded path", { $ref: "%2e%2e/base.tokens.json" }],
  [
    "a file with keys beside $ref that would override it",
    { $ref: "base.tokens.json", size: {} },
  ],
];

for (const [form, source] of REFUSED_SOURCES) {
  await test(`a source that references ${form} is refused where it stands, in a set and in a context; a reader that resolves or skips it fails it`, () => {
    const issues = resolverIssues({
      version: "2025.10",
      $defs: { base: {} },
      sets: {
        base: { sources: [{ $ref: "base.tokens.json" }] },
        extra: { sources: [source] },
      },
      modifiers: { theme: { contexts: { light: [source], dark: [] } } },
      resolutionOrder: [
        { $ref: "#/sets/base" },
        { $ref: "#/sets/extra" },
        { $ref: "#/modifiers/theme" },
      ],
    });
    assert.deepEqual(
      sorted(issues.map(({ file, path }) => `${file} ${path}`)),
      [
        "design.resolver.json modifiers.theme.contexts.light.0",
        "design.resolver.json sets.extra.sources.0",
      ],
    );
  });
}
