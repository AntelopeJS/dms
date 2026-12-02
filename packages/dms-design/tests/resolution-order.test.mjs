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
