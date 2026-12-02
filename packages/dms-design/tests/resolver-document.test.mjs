import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_INPUT } from "../dist/index.js";
import {
  designOf,
  issuesOf,
  number,
  resolvedCss,
  resolverIssues,
  sorted,
  srgb,
} from "./helpers/designs.mjs";

const RESOLVER = {
  version: "2025.10",
  sets: { base: { sources: [{ $ref: "base.tokens.json" }] } },
  resolutionOrder: [{ $ref: "#/sets/base" }],
};

const DARK = { theme: "dark", contrast: "normal" };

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

await test("the resolver refuses another version, missing sets and references out of the folder; a reader that ignores them fails it", () => {
  assert.equal(
    resolverIssues({ ...RESOLVER, version: "2026.01" })[0]?.path,
    "version",
  );
  const issues = resolverIssues({
    ...RESOLVER,
    sets: { base: { sources: [{ $ref: "../outside.tokens.json" }] } },
    resolutionOrder: [{ $ref: "#/sets/base" }, { $ref: "#/sets/missing" }],
  });
  assert.deepEqual(sorted(issues.map(({ path }) => path)), [
    "resolutionOrder.1",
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

await test("a set that references itself, directly or through another set, is refused at each reference of the cycle, while two sets may share a set; a reader that loops, reports the cycle from the listed set only, or takes a shared set for a cycle fails it", () => {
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
      "sets.ping.sources.0: is part of a reference cycle: #/sets/pong -> #/sets/ping -> #/sets/pong",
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

await test("keys beside $ref override the keys of the token file it references, each replaced whole (resolver module 4.2.2); a reader that refuses them, keeps the file's value or merges a group fails it", () => {
  const css = resolvedCss(
    {
      ...RESOLVER,
      sets: {
        base: {
          sources: [
            {
              $ref: "base.tokens.json",
              size: number(2),
              color: { red: { $type: "color", $value: srgb("#ff0000") } },
            },
          ],
        },
      },
    },
    {
      "base.tokens.json": {
        size: number(1),
        gap: number(3),
        color: {
          red: { $type: "color", $value: srgb("#aa0000") },
          blue: { $type: "color", $value: srgb("#0000aa") },
        },
      },
    },
  );
  assert.deepEqual(css, { "color.red": "#ff0000", gap: "3", size: "2" });
});

await test("a token set beside $ref is declared in the resolver document, so its problems point there, and the file's problems point at the file; a reader that credits one file with both fails it", () => {
  const issues = issuesOf(() =>
    designOf({
      "theme.json": { resolver: "design.resolver.json" },
      "design.resolver.json": {
        ...RESOLVER,
        sets: {
          base: {
            sources: [
              {
                $ref: "base.tokens.json",
                size: { $type: "number", $value: "2" },
              },
            ],
          },
        },
      },
      "base.tokens.json": { gap: { $type: "number", $value: "3" } },
    }),
  );
  assert.deepEqual(sorted(issues.map(({ file, path }) => `${file} ${path}`)), [
    "base.tokens.json gap.$value",
    "design.resolver.json sets.base.sources.0.size.$value",
  ]);
});

await test("Example 12 of the resolver module: a reference to any place of the document takes the keys beside $ref over that place's keys; a reader that refuses the pointer or the keys fails it", () => {
  const brown = { $type: "color", $value: srgb("#8b4513") };
  const green = { $type: "color", $value: srgb("#008000") };
  const css = resolvedCss({
    version: "2025.10",
    $defs: { animal: { color: brown, legs: number(4) } },
    sets: {
      lizard: {
        sources: [{ color: green, $ref: "#/$defs/animal", size: number(1) }],
      },
    },
    resolutionOrder: [{ $ref: "#/sets/lizard" }],
  });
  assert.deepEqual(css, { color: "#008000", legs: "4", size: "1" });
});

await test("keys beside a $ref in resolutionOrder override the set or the modifier it references; a reader that refuses them or ignores the override fails it", () => {
  const resolver = {
    version: "2025.10",
    sets: { base: { sources: [{ $ref: "base.tokens.json" }] } },
    modifiers: {
      theme: {
        contexts: { light: [{ $ref: "light.tokens.json" }], dark: [] },
      },
    },
    resolutionOrder: [
      { $ref: "#/sets/base", description: "Foundation" },
      {
        $ref: "#/modifiers/theme",
        default: "light",
        contexts: { light: [], dark: [{ $ref: "dark.tokens.json" }] },
      },
    ],
  };
  const files = {
    "base.tokens.json": { ink: number(1) },
    "light.tokens.json": { ink: number(2) },
    "dark.tokens.json": { ink: number(3) },
  };
  assert.deepEqual(resolvedCss(resolver, files), { ink: "1" });
  assert.deepEqual(resolvedCss(resolver, files, DARK), { ink: "3" });
});

await test("sources that override a set stand at their reference, so they may reference the place that reference goes through; a reader that takes that place for a cycle fails it", () => {
  const base = { sources: [{ ink: number(1) }] };
  const throughDefs = resolvedCss({
    version: "2025.10",
    $defs: { alias: { $ref: "#/sets/base" } },
    sets: { base },
    resolutionOrder: [
      {
        $ref: "#/$defs/alias",
        sources: [{ $ref: "#/$defs/alias" }, { gap: number(2) }],
      },
    ],
  });
  const throughSource = resolvedCss({
    version: "2025.10",
    sets: { base, picked: { sources: [{ $ref: "#/sets/base" }] } },
    resolutionOrder: [
      {
        $ref: "#/sets/picked/sources/0",
        sources: [{ $ref: "#/sets/picked/sources/0" }, { gap: number(2) }],
      },
    ],
  });
  for (const css of [throughDefs, throughSource]) {
    assert.deepEqual(css, { gap: "2", ink: "1" });
  }
});

await test("a problem under a key that an inner reference overrides is reported where that reference writes the key; a reader that reports it at the outer reference fails it", () => {
  const issues = resolverIssues({
    version: "2025.10",
    $defs: {
      picked: {
        $ref: "#/sets/empty",
        sources: [{ $ref: "#/resolutionOrder/0" }],
      },
    },
    sets: {
      empty: { sources: [] },
      outer: { sources: [{ $ref: "#/$defs/picked", description: "Picked" }] },
    },
    resolutionOrder: [{ $ref: "#/sets/outer" }],
  });
  assert.deepEqual(
    issues.map(({ path }) => path),
    ["$defs.picked.sources.0"],
  );
});

await test("Example 19 of the resolver module: a resolver bundled into $defs resolves like the same resolver with its files, and $defs that nothing references is no error; a reader that refuses #/$defs pointers fails it", () => {
  const files = {
    "foundation/colors.json": {
      color: { ink: { $type: "color", $value: srgb("#111111") } },
    },
    "foundation/size.json": { size: { gap: number(4) } },
    "theme/light.json": {
      color: { bg: { $type: "color", $value: srgb("#ffffff") } },
    },
    "theme/dark.json": {
      color: { bg: { $type: "color", $value: srgb("#000000") } },
    },
  };
  /**
   * @param {(file: string) => string} reference
   */
  const resolverWith = (reference) => ({
    version: "2025.10",
    sets: {
      foundation: {
        sources: [
          { $ref: reference("foundation/colors.json") },
          { $ref: reference("foundation/size.json") },
        ],
      },
    },
    modifiers: {
      theme: {
        contexts: {
          light: [
            { $ref: reference("foundation/colors.json") },
            { $ref: reference("theme/light.json") },
          ],
          dark: [
            { $ref: reference("foundation/colors.json") },
            { $ref: reference("theme/dark.json") },
          ],
        },
      },
    },
    resolutionOrder: [
      { $ref: "#/sets/foundation" },
      { $ref: "#/modifiers/theme" },
    ],
  });
  const unbundled = resolverWith((file) => file);
  const bundled = {
    ...resolverWith((file) => `#/$defs/${file.replaceAll("/", "~1")}`),
    $defs: { ...files, notes: "free text", list: [1, 2] },
  };
  for (const input of [DEFAULT_INPUT, DARK]) {
    const fromFiles = resolvedCss(unbundled, files, input);
    assert.equal(Object.keys(fromFiles).length, 3);
    assert.deepEqual(resolvedCss(bundled, {}, input), fromFiles);
  }
});

/** @type {readonly [string, string, Record<string, string>][]} */
const POINTERS = [
  ["a source of a set", "#/sets/base/sources/0", { ink: "1" }],
  ["inline tokens of a set", "#/sets/base/sources/1", { "space.gap": "4" }],
  ["a group inside inline tokens", "#/sets/base/sources/1/space", { gap: "4" }],
  ["a set, its name percent-encoded", "#/sets/brand%20colors", { brand: "7" }],
  ["a place that references a set", "#/$defs/alias", { brand: "7" }],
];

for (const [form, pointer, expected] of POINTERS) {
  await test(`a source may point at ${form}, in a set and in a context (resolver module 4.2.1); a reader that refuses the pointer or resolves it elsewhere fails it`, () => {
    /**
     * @param {object[]} picked
     * @param {object[]} light
     */
    const resolverWith = (picked, light) => ({
      version: "2025.10",
      $defs: { alias: { $ref: "#/sets/brand colors" } },
      sets: {
        base: {
          sources: [
            { $ref: "base.tokens.json" },
            { space: { gap: number(4) } },
          ],
        },
        "brand colors": { sources: [{ brand: number(7) }] },
        picked: { sources: picked },
      },
      modifiers: { theme: { contexts: { light, dark: [] } } },
      resolutionOrder: [
        { $ref: "#/sets/picked" },
        { $ref: "#/modifiers/theme" },
      ],
    });
    const files = { "base.tokens.json": { ink: number(1) } };
    assert.deepEqual(
      resolvedCss(resolverWith([{ $ref: pointer }], []), files),
      expected,
    );
    assert.deepEqual(
      resolvedCss(resolverWith([], [{ $ref: pointer }]), files),
      expected,
    );
  });
}

await test("Example 11 of the resolver module: two references that point at each other through $defs are a cycle; a reader that loops or resolves them fails it", () => {
  const issues = resolverIssues({
    version: "2025.10",
    $defs: {
      foo: { bar: { $ref: "#/$defs/baz/bat" } },
      baz: { bat: { $ref: "#/$defs/foo/bar" } },
    },
    sets: { base: { sources: [{ $ref: "#/$defs/foo/bar" }] } },
    resolutionOrder: [{ $ref: "#/sets/base" }],
  });
  assert.deepEqual(
    issues.map(({ path, message }) => `${path}: ${message}`),
    [
      "$defs.baz.bat: is part of a reference cycle: #/$defs/foo/bar -> #/$defs/baz/bat -> #/$defs/foo/bar",
    ],
  );
});

/** @type {readonly [string, object][]} */
const REFUSED_SOURCES = [
  [
    "a modifier, which only resolutionOrder references",
    { $ref: "#/modifiers/theme" },
  ],
  ["a resolutionOrder item", { $ref: "#/resolutionOrder/0" }],
  ["a set that does not exist", { $ref: "#/sets/missing" }],
  ["a place that does not exist", { $ref: "#/$defs/missing" }],
  ["a fragment that is not a JSON pointer", { $ref: "#sets/base" }],
  ["an escape JSON pointers do not define", { $ref: "#/sets/base~2" }],
  ["a part of a token file", { $ref: "base.tokens.json#/size" }],
  ["a remote file", { $ref: "https://example.com/base.tokens.json" }],
  ["a file outside the folder", { $ref: "../base.tokens.json" }],
  ["a percent-encoded path", { $ref: "%2e%2e/base.tokens.json" }],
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

await test("a key beside a $ref to a set must be a key of a set, since it overrides the set and not its tokens; a reader that drops the key or reads it as a token fails it", () => {
  const issues = resolverIssues({
    ...RESOLVER,
    sets: {
      base: { sources: [{ $ref: "base.tokens.json" }] },
      extra: { sources: [{ $ref: "#/sets/base", size: number(2) }] },
    },
    resolutionOrder: [{ $ref: "#/sets/extra" }],
  });
  assert.deepEqual(
    issues.map(({ path }) => path),
    ["sets.extra.sources.0.size"],
  );
});

await test("a problem in tokens the resolver document holds is reported at its JSON path in that document: inline in a set, in $defs, and beside a $ref that overrides a key; a reader that reports the path inside the tokens alone, which names no place in the resolver, fails it", () => {
  const notTokens =
    "must be a token (an object with $value) or a group (an object)";
  assert.deepEqual(
    resolverIssues({
      version: "2025.10",
      $defs: { d2: { a: number(1), b: [1] } },
      sets: {
        c: {
          sources: [{ inline: [1] }, { $ref: "#/$defs/d2", sources: [1] }],
        },
      },
      resolutionOrder: [{ $ref: "#/sets/c" }],
    }),
    [
      {
        file: "design.resolver.json",
        path: "sets.c.sources.0.inline",
        message: notTokens,
      },
      { file: "design.resolver.json", path: "$defs.d2.b", message: notTokens },
      {
        file: "design.resolver.json",
        path: "sets.c.sources.1.sources",
        message: notTokens,
      },
    ],
  );
});
