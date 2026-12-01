import assert from "node:assert/strict";
import test from "node:test";
import { readDesign, VISION_MAX_LENGTH } from "../dist/index.js";
import {
  designOf,
  fixtureFolder,
  issuesOf,
  sorted,
  tokensDesign,
} from "./helpers/designs.mjs";

const RESOLVER = {
  version: "2025.10",
  sets: { base: { sources: [{ $ref: "base.tokens.json" }] } },
  resolutionOrder: [{ $ref: "#/sets/base" }],
};

/**
 * The issues of a design whose base token file is `tokens`.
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
 * The issues of a design whose resolver document is `resolver`.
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
