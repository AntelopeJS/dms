import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import { readDesign, VISION_MAX_LENGTH } from "../dist/index.js";
import {
  designOf,
  fixtureFolder,
  issuesOf,
  onDisk,
  sorted,
  tokensDesign,
} from "./helpers/designs.mjs";

const RESOLVER = {
  version: "2025.10",
  sets: { base: { sources: [{ $ref: "base.tokens.json" }] } },
  resolutionOrder: [{ $ref: "#/sets/base" }],
};

/**
 * @param {object} tokens
 */
const tokenIssues = (tokens) =>
  issuesOf(() =>
    designOf({
      "theme.json": { resolver: "design.resolver.json" },
      "design.resolver.json": RESOLVER,
      "base.tokens.json": tokens,
    }),
  );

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

const SENTINEL = "PRIVATE-SENTINEL";

await test("the example design system reads whole: envelope, vision and every source the resolver lists; a reader that skips a source or a context fails it", () => {
  const design = readDesign(fixtureFolder("maison-ocre"));
  assert.ok(design !== undefined);
  assert.deepEqual(design.files, [
    "theme.json",
    "vision.md",
    "tokens/design.resolver.json",
    "tokens/palette.tokens.json",
    "tokens/base.tokens.json",
    "tokens/light.tokens.json",
    "tokens/dark.tokens.json",
    "tokens/contrast-increased.tokens.json",
  ]);
  assert.equal(design.envelope.brand?.name, "Maison Ocre");
  assert.deepEqual(design.envelope.roles, { primary: "terracotta" });
  assert.match(design.vision ?? "", /^Maison Ocre is a fictional atelier/u);
  assert.deepEqual(
    design.layers.map(({ when, tokens }) => [
      when?.axis,
      when?.context,
      tokens.length,
    ]),
    [
      [undefined, undefined, 25],
      [undefined, undefined, 8],
      ["theme", "light", 8],
      ["theme", "dark", 8],
      ["contrast", "increased", 1],
    ],
  );
});

await test("a folder without theme.json holds no design system; a reader that throws on a project without design/ fails it", () => {
  assert.equal(readDesign(fixtureFolder("absent")), undefined);
  assert.equal(designOf({}), undefined);
});

await test("a file whose real path leaves the design folder is refused, whichever file the link stands for; a reader that follows links out of the folder fails it", (t) => {
  const root = onDisk(
    t,
    {
      "outside.txt": SENTINEL,
      "outside-theme.json": { brand: { name: SENTINEL } },
      "outside.resolver.json": { ...RESOLVER, description: SENTINEL },
      "outside.tokens.json": {
        leak: { $type: "number", $value: 1, $description: SENTINEL },
      },
      "shared/palette.tokens.json": {
        leak: { $type: "number", $value: 2, $description: SENTINEL },
      },
      "vision/theme.json": { vision: "vision.md" },
      "resolver/theme.json": { resolver: "design.resolver.json" },
      "tokens/theme.json": { resolver: "design.resolver.json" },
      "tokens/design.resolver.json": {
        ...RESOLVER,
        sets: {
          base: {
            sources: [
              { $ref: "base.tokens.json" },
              { $ref: "shared/palette.tokens.json" },
            ],
          },
        },
      },
    },
    {
      "theme/theme.json": "../outside-theme.json",
      "vision/vision.md": "../outside.txt",
      "resolver/design.resolver.json": "../outside.resolver.json",
      "tokens/base.tokens.json": "../outside.tokens.json",
      "tokens/shared": "../shared",
    },
  );
  const refused = (/** @type {string} */ folder) =>
    issuesOf(() => readDesign(join(root, folder)));
  for (const [folder, files] of [
    ["theme", ["theme.json"]],
    ["vision", ["vision.md"]],
    ["resolver", ["design.resolver.json"]],
    ["tokens", ["base.tokens.json", "shared/palette.tokens.json"]],
  ]) {
    const issues = refused(folder);
    assert.deepEqual(sorted(issues.map(({ file }) => file)), files);
    assert.doesNotMatch(JSON.stringify(issues), new RegExp(SENTINEL, "u"));
  }
});

await test("a link that stays inside the design folder is read, and so is a design folder reached through a link; a reader that refuses every link fails it", (t) => {
  const root = onDisk(
    t,
    {
      "design/theme.json": {
        vision: "vision.md",
        resolver: "design.resolver.json",
      },
      "design/notes/vision.md": "Inside",
      "design/design.resolver.json": RESOLVER,
      "design/tokens/base.tokens.json": {
        size: { $type: "number", $value: 1 },
      },
    },
    {
      "design/vision.md": "notes/vision.md",
      "design/base.tokens.json": "tokens/base.tokens.json",
      linked: "design",
    },
  );
  for (const folder of ["design", "linked"]) {
    const design = readDesign(join(root, folder));
    assert.equal(design?.vision, "Inside");
    assert.deepEqual(
      design?.layers.flatMap(({ tokens }) => tokens.map(({ path }) => path)),
      ["size"],
    );
  }
});

await test("a path that names a folder is refused as a problem of the design system; a reader that throws a file system error fails it", (t) => {
  const root = onDisk(
    t,
    {
      "theme.json": { vision: "notes", resolver: "design.resolver.json" },
      "notes/vision.md": "Inside",
      "design.resolver.json/base.tokens.json": {},
    },
    {},
  );
  assert.deepEqual(
    sorted(issuesOf(() => readDesign(root)).map(({ file }) => file)),
    ["design.resolver.json", "notes"],
  );
});

await test("an envelope with only a name needs no resolver; a reader that demands token files fails it", () => {
  const design = designOf({ "theme.json": { brand: { name: "Bare" } } });
  assert.deepEqual(design?.layers, []);
  assert.deepEqual(design?.files, ["theme.json"]);
});

await test("theme.json refuses unknown fields, free roles, logos outside brand/, an SVG e-mail logo and paths that leave the folder, each at its path", () => {
  const issues = issuesOf(() =>
    designOf({
      "theme.json": {
        rols: {},
        roles: { primary: "brand", accent: "violet" },
        brand: {
          logo: {
            default: { light: "logo.svg" },
            email: { light: "brand/logo.svg" },
          },
        },
        vision: "../vision.md",
      },
    }),
  );
  const paths = sorted(issues.map(({ file, path }) => `${file} ${path}`));
  assert.deepEqual(paths, [
    "theme.json brand.logo.default.light",
    "theme.json brand.logo.email.light",
    "theme.json roles.accent",
    "theme.json rols",
    "theme.json vision",
  ]);
});

await test("a vision longer than the bound is refused, so the agent context stays bounded; a reader that only reads it fails it", () => {
  const issues = issuesOf(() =>
    designOf({
      "theme.json": { vision: "vision.md" },
      "vision.md": "x".repeat(VISION_MAX_LENGTH + 1),
    }),
  );
  assert.deepEqual(
    issues.map(({ file }) => file),
    ["vision.md"],
  );
  assert.ok(
    designOf({
      "theme.json": { vision: "vision.md" },
      "vision.md": "x".repeat(VISION_MAX_LENGTH),
    }),
  );
});

await test("every problem of every file is reported at once; a reader that stops at the first file fails it", () => {
  const issues = issuesOf(() =>
    designOf({
      "theme.json": { resolver: "design.resolver.json", vision: "missing.md" },
      "design.resolver.json": {
        ...RESOLVER,
        sets: {
          base: {
            sources: [
              { $ref: "base.tokens.json" },
              { $ref: "gone.tokens.json" },
            ],
          },
        },
      },
      "base.tokens.json": {
        size: { $type: "dimension", $value: { value: 1, unit: "em" } },
      },
    }),
  );
  assert.deepEqual(sorted(issues.map(({ file }) => file)), [
    "base.tokens.json",
    "gone.tokens.json",
    "missing.md",
  ]);
});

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

await test("a token type without a CSS value is refused, so no token compiles to nothing; a reader that skips it fails it", () => {
  const issues = tokenIssues({
    heading: {
      $type: "typography",
      $value: {
        fontFamily: "Inter",
        fontSize: { value: 1, unit: "rem" },
        fontWeight: 600,
        letterSpacing: { value: 0, unit: "rem" },
        lineHeight: 1.2,
      },
    },
  });
  assert.deepEqual(
    issues.map(({ path }) => path),
    ["heading.$type"],
  );
  assert.match(issues[0]?.message ?? "", /typography tokens have no CSS form/u);
});

await test("a token without a type, a group extension, a name a CSS variable cannot hold and a token with children are refused at their paths", () => {
  const issues = tokenIssues({
    loose: { $value: { value: 1, unit: "px" } },
    space: {
      $extends: "{size}",
      sm: { $type: "dimension", $value: { value: 1, unit: "px" } },
    },
    "two words": { $type: "number", $value: 1 },
    parent: { $type: "number", $value: 1, child: { $value: 2 } },
  });
  assert.deepEqual(sorted(issues.map(({ path }) => path)), [
    "loose",
    "parent.child",
    "space.$extends",
    "two words",
  ]);
});

await test("a value is checked against its type: units, color spaces, component ranges and a hex that disagrees with its components", () => {
  const issues = tokenIssues({
    size: { $type: "dimension", $value: { value: 1, unit: "em" } },
    hue: {
      $type: "color",
      $value: { colorSpace: "oklch", components: [1.5, 0.1, 360] },
    },
    clash: {
      $type: "color",
      $value: { colorSpace: "srgb", components: [1, 1, 1], hex: "#000000" },
    },
    curve: { $type: "cubicBezier", $value: [1.2, 0, 0.5, 1] },
    dash: { $type: "strokeStyle", $value: { dashArray: [], lineCap: "round" } },
  });
  assert.deepEqual(
    sorted([...new Set(issues.map(({ path }) => path?.split(".")[0]))]),
    ["clash", "curve", "dash", "hue", "size"],
  );
  assert.ok(
    issues.some(({ message }) =>
      message.includes(
        "#000000 does not match the components, which give #ffffff",
      ),
    ),
  );
});

await test("an inherited group type types the tokens under it, and an alias needs no type; a reader that requires $type on every token fails it", () => {
  const design = tokensDesign({
    base: {
      color: {
        $type: "color",
        white: { $value: { colorSpace: "srgb", components: [1, 1, 1] } },
      },
      surface: { $value: "{color.white}" },
    },
  });
  assert.deepEqual(
    design.layers[0]?.tokens.map(({ path, value }) => [
      path,
      value.kind,
      value.type,
    ]),
    [
      ["color.white", "literal", "color"],
      ["surface", "alias", undefined],
    ],
  );
});

await test("theme.json points each input role at one of the seven roles; a schema that takes a palette or a free name fails it", () => {
  const design = designOf({
    "theme.json": { inputRoles: { assistant: "secondary" } },
  });
  assert.deepEqual(design?.envelope.inputRoles, { assistant: "secondary" });
  const issues = issuesOf(() =>
    designOf({
      "theme.json": {
        inputRoles: { assistant: "violet", "Side Panel": "primary" },
      },
    }),
  );
  assert.deepEqual(sorted(issues.map(({ path }) => path)), [
    "inputRoles.Side Panel",
    "inputRoles.assistant",
  ]);
});
