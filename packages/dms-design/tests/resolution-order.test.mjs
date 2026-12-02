import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_INPUT } from "../dist/index.js";
import {
  number,
  resolvedCss,
  resolverIssues,
  sorted,
  srgb,
} from "./helpers/designs.mjs";

const DARK = { theme: "dark", contrast: "normal" };

await test("Example 8 of the resolver module: sets and a modifier declared inline in resolutionOrder resolve like the same ones declared under sets and modifiers and referenced; a reader that refuses inline items or skips their sources fails it", () => {
  const files = {
    "foundation/size.json": { size: { gap: number(4) } },
    "foundation/typography.json": { font: { scale: number(1.25) } },
    "foundation/animation.json": { motion: { speed: number(2) } },
    "theme/light.json": {
      color: { bg: { $type: "color", $value: srgb("#ffffff") } },
    },
    "theme/dark.json": {
      color: { bg: { $type: "color", $value: srgb("#000000") } },
    },
  };
  const theme = {
    description: "Color theme",
    contexts: {
      light: [{ $ref: "theme/light.json" }],
      dark: [{ $ref: "theme/dark.json" }],
    },
    default: "light",
  };
  const inline = {
    version: "2025.10",
    sets: { Animation: { sources: [{ $ref: "foundation/animation.json" }] } },
    resolutionOrder: [
      {
        type: "set",
        name: "Size",
        sources: [{ $ref: "foundation/size.json" }],
      },
      {
        type: "set",
        name: "Typography",
        sources: [{ $ref: "foundation/typography.json" }],
      },
      {
        type: "set",
        name: "Animation",
        sources: [{ $ref: "#/sets/Animation" }],
      },
      { type: "modifier", name: "theme", ...theme },
    ],
  };
  const declared = {
    version: "2025.10",
    sets: {
      Size: { sources: [{ $ref: "foundation/size.json" }] },
      Typography: { sources: [{ $ref: "foundation/typography.json" }] },
      Animation: { sources: [{ $ref: "foundation/animation.json" }] },
    },
    modifiers: { theme },
    resolutionOrder: [
      { $ref: "#/sets/Size" },
      { $ref: "#/sets/Typography" },
      { $ref: "#/sets/Animation" },
      { $ref: "#/modifiers/theme" },
    ],
  };
  for (const input of [DEFAULT_INPUT, DARK]) {
    const fromDeclared = resolvedCss(declared, files, input);
    assert.equal(Object.keys(fromDeclared).length, 4);
    assert.deepEqual(resolvedCss(inline, files, input), fromDeclared);
  }
});

/** @type {readonly [string, object[], string[]][]} */
const INLINE_REFUSALS = [
  [
    "an inline set without a name",
    [{ type: "set", sources: [] }],
    ["resolutionOrder.0.name"],
  ],
  [
    "an inline modifier without a type",
    [{ name: "theme", contexts: { light: [], dark: [] } }],
    ["resolutionOrder.0.type"],
  ],
  [
    "an inline item whose type is neither set nor modifier",
    [{ type: "group", name: "base", sources: [] }],
    ["resolutionOrder.0.type"],
  ],
  [
    "a name that two inline items share",
    [
      { type: "set", name: "theme", sources: [] },
      { type: "modifier", name: "theme", contexts: { light: [], dark: [] } },
    ],
    ["resolutionOrder.1.name"],
  ],
];

for (const [form, items, paths] of INLINE_REFUSALS) {
  await test(`${form} is refused at its path, as the resolver module requires (4.1.6.1); a reader that accepts it or refuses the whole item fails it`, () => {
    const issues = resolverIssues({
      version: "2025.10",
      resolutionOrder: items,
    });
    assert.deepEqual(sorted(issues.map(({ path }) => path)), paths);
  });
}

const THEME = { contexts: { light: [], dark: [] } };

/**
 * @param {import("../dist/index.js").DesignIssue} issue
 */
const issueText = ({ file, path, message }) => `${file} ${path}: ${message}`;

/** @type {readonly [string, { sets?: object, modifiers?: object }, string][]} */
const UNLISTED = [
  [
    "a set source that references a modifier",
    {
      sets: { spare: { sources: [{ $ref: "#/modifiers/theme" }] } },
      modifiers: { theme: THEME },
    },
    "#/sets/spare",
  ],
  [
    "a set source that references a resolutionOrder item",
    { sets: { spare: { sources: [{ $ref: "#/resolutionOrder/0" }] } } },
    "#/sets/spare",
  ],
  [
    "a set that references itself",
    { sets: { spare: { sources: [{ $ref: "#/sets/spare" }] } } },
    "#/sets/spare",
  ],
  [
    "a set source that points at nothing",
    { sets: { spare: { sources: [{ $ref: "#/sets/nope" }] } } },
    "#/sets/spare",
  ],
  [
    "a set source outside the folder",
    { sets: { spare: { sources: [{ $ref: "../outside.tokens.json" }] } } },
    "#/sets/spare",
  ],
  [
    "a context source that references a modifier",
    {
      modifiers: {
        theme: THEME,
        contrast: {
          contexts: { normal: [], increased: [{ $ref: "#/modifiers/theme" }] },
        },
      },
    },
    "#/modifiers/contrast",
  ],
  [
    "a modifier without contexts",
    { modifiers: { theme: { contexts: {} } } },
    "#/modifiers/theme",
  ],
  [
    "a modifier whose default is none of its contexts",
    { modifiers: { theme: { ...THEME, default: "sepia" } } },
    "#/modifiers/theme",
  ],
  [
    "a modifier of an axis the DMS does not compile",
    { modifiers: { density: { contexts: { compact: [], regular: [] } } } },
    "#/modifiers/density",
  ],
];

for (const [form, declared, reference] of UNLISTED) {
  await test(`${form} is refused also where resolutionOrder does not list it, at the path and with the message it has when listed; a reader that checks only what resolutionOrder reaches fails it`, () => {
    const document = {
      version: "2025.10",
      ...declared,
      sets: { base: { sources: [] }, ...declared.sets },
    };
    const unlisted = resolverIssues({
      ...document,
      resolutionOrder: [{ $ref: "#/sets/base" }],
    });
    const listed = resolverIssues({
      ...document,
      resolutionOrder: [{ $ref: "#/sets/base" }, { $ref: reference }],
    });
    assert.deepEqual(
      sorted(unlisted.map(issueText)),
      sorted(listed.map(issueText)),
    );
  });
}

await test("the sources and contexts a set or a modifier declares are checked also where the reference that lists it overrides them; a reader that reads only the overriding ones fails it", () => {
  const document = {
    version: "2025.10",
    sets: { base: { sources: [{ $ref: "#/resolutionOrder/0" }] } },
    modifiers: {
      theme: { contexts: { light: [{ $ref: "#/modifiers/theme" }], dark: [] } },
    },
  };
  const overridden = resolverIssues({
    ...document,
    resolutionOrder: [
      { $ref: "#/sets/base", sources: [{ ink: number(1) }] },
      { $ref: "#/modifiers/theme", contexts: THEME.contexts },
    ],
  });
  const plain = resolverIssues({
    ...document,
    resolutionOrder: [{ $ref: "#/sets/base" }, { $ref: "#/modifiers/theme" }],
  });
  assert.deepEqual(
    sorted(overridden.map(issueText)),
    sorted(plain.map(issueText)),
  );
});

await test("a set and a modifier declared under sets and modifiers may share a name in resolutionOrder (the module's note on names); a reader that takes them for duplicates fails it", () => {
  const css = resolvedCss({
    version: "2025.10",
    sets: { theme: { sources: [{ base: number(1) }] } },
    modifiers: {
      theme: { contexts: { light: [{ light: number(2) }], dark: [] } },
    },
    resolutionOrder: [{ $ref: "#/sets/theme" }, { $ref: "#/modifiers/theme" }],
  });
  assert.deepEqual(css, { base: "1", light: "2" });
});
