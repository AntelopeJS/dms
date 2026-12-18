import assert from "node:assert/strict";
import test from "node:test";
import { compileDesign, dmsDefaultDesign } from "../dist/index.js";
import {
  blockOf,
  designOf,
  issuesOf,
  tokensDesign,
} from "./helpers/designs.mjs";

const TOKEN = (/** @type {string} */ hex, /** @type {number} */ level) => ({
  brand: {
    $type: "color",
    $value: { colorSpace: "srgb", components: [level, level, level], hex },
  },
});

/**
 * @param {unknown} colorModes
 * @param {Record<string, string[]>} contexts
 * @param {Record<string, unknown>} [extraModifiers]
 * @returns {Record<string, unknown>}
 */
const files = (colorModes, contexts, extraModifiers = {}) => {
  /** @type {Record<string, unknown>} */
  const theme = { resolver: "design.resolver.json" };
  if (colorModes !== undefined) theme["colorModes"] = colorModes;
  const modifiers = {
    theme: {
      contexts: Object.fromEntries(
        Object.entries(contexts).map(([context, refs]) => [
          context,
          refs.map(($ref) => ({ $ref })),
        ]),
      ),
    },
    ...extraModifiers,
  };
  return {
    "theme.json": theme,
    "design.resolver.json": {
      version: "2025.10",
      sets: { base: { sources: [{ $ref: "base.tokens.json" }] } },
      modifiers,
      resolutionOrder: [
        { $ref: "#/sets/base" },
        ...Object.keys(modifiers).map((name) => ({
          $ref: `#/modifiers/${name}`,
        })),
      ],
    },
    "base.tokens.json": {},
    "light.tokens.json": TOKEN("#111111", 17 / 255),
    "dark.tokens.json": TOKEN("#eeeeee", 238 / 255),
  };
};

/** @param {string[]} contexts */
const only = (...contexts) =>
  Object.fromEntries(
    contexts.map((context) => [context, [`${context}.tokens.json`]]),
  );

await test("theme.json colorModes parses a list of one or both modes; a parser that drops the field or rejects a single mode fails it", () => {
  for (const modes of [
    ["dark"],
    ["light"],
    ["light", "dark"],
    ["dark", "light"],
  ]) {
    const design = designOf(files(modes, only("light", "dark")));
    assert.deepEqual(design?.envelope.colorModes, modes);
  }
  assert.equal(
    designOf(files(undefined, only("light", "dark")))?.envelope.colorModes,
    undefined,
  );
});

await test("colorModes refuses an empty list, a duplicate and an unknown mode; a schema that takes any string array fails it", () => {
  for (const modes of [[], ["dark", "dark"], ["sepia"], "dark"]) {
    const issues = issuesOf(() =>
      designOf(files(modes, only("light", "dark"))),
    );
    assert.deepEqual(
      issues.map(({ file, path }) => [file, path.split(".")[0]]),
      [["theme.json", "colorModes"]],
      JSON.stringify(modes),
    );
  }
  const [duplicate] = issuesOf(() =>
    designOf(files(["dark", "dark"], only("light", "dark"))),
  );
  assert.match(duplicate?.message ?? "", /once/u);
});

await test("a dark-only system whose resolver declares only dark compiles, and its .dark block carries its token; a resolver that still demands both modes fails it", () => {
  const design = designOf(files(["dark"], only("dark")));
  assert.ok(design !== undefined);
  const { css, colorModes } = compileDesign([design]);
  assert.deepEqual(colorModes, ["dark"]);
  assert.equal(blockOf(css, ".dark").get("--brand"), "#eeeeee");
});

await test("a light-only system whose resolver declares only light compiles with its token in the light block", () => {
  const design = designOf(files(["light"], only("light")));
  assert.ok(design !== undefined);
  const { css, colorModes } = compileDesign([design]);
  assert.deepEqual(colorModes, ["light"]);
  assert.equal(blockOf(css, ":root").get("--brand"), "#111111");
});

await test("a single-mode system may still declare both modes, as the builder's resolver does; a rule that refuses the other mode fails it", () => {
  const design = designOf(files(["dark"], only("light", "dark")));
  assert.ok(design !== undefined);
  assert.deepEqual(compileDesign([design]).colorModes, ["dark"]);
});

await test("a dark-only system declaring only light is refused at modifiers.theme.contexts with the mode it may declare; a rule that checks the count alone fails it", () => {
  const issues = issuesOf(() => designOf(files(["dark"], only("light"))));
  assert.deepEqual(
    issues.map(({ path, message }) => [path, message]),
    [
      [
        "modifiers.theme.contexts",
        "must be dark, the mode theme.json supports, or light and dark",
      ],
    ],
  );
  const unknown = issuesOf(() =>
    designOf(files(["dark"], { dark: ["dark.tokens.json"], sepia: [] })),
  );
  assert.deepEqual(
    unknown.map(({ path }) => path),
    ["modifiers.theme.contexts"],
  );
});

await test("a system without colorModes keeps the exact light and dark rule; a rule relaxed for every system fails it", () => {
  for (const contexts of [only("dark"), only("light")]) {
    const issues = issuesOf(() => designOf(files(undefined, contexts)));
    assert.deepEqual(
      issues.map(({ path, message }) => [path, message]),
      [["modifiers.theme.contexts", "must be exactly light and dark"]],
    );
  }
  const both = issuesOf(() => designOf(files(["light", "dark"], only("dark"))));
  assert.deepEqual(
    both.map(({ message }) => message),
    ["must be exactly light and dark"],
  );
});

await test("the contrast modifier keeps its exact rule under a single-mode system", () => {
  const issues = issuesOf(() =>
    designOf(
      files(["dark"], only("dark"), {
        contrast: { contexts: { normal: [{ $ref: "dark.tokens.json" }] } },
      }),
    ),
  );
  assert.deepEqual(
    issues.map(({ path, message }) => [path, message]),
    [["modifiers.contrast.contexts", "must be exactly normal and increased"]],
  );
});

await test("compileDesign answers both modes for the DMS default alone, and the project's list, in canonical order, when a project lies over it", () => {
  const dms = dmsDefaultDesign();
  assert.deepEqual(compileDesign(dms.sources, dms).colorModes, [
    "light",
    "dark",
  ]);
  const project = designOf(files(["dark", "light"], only("light", "dark")));
  assert.ok(project !== undefined);
  assert.deepEqual(compileDesign([...dms.sources, project], dms).colorModes, [
    "light",
    "dark",
  ]);
  const dark = designOf(files(["dark"], only("dark")));
  assert.ok(dark !== undefined);
  assert.deepEqual(compileDesign([...dms.sources, dark], dms).colorModes, [
    "dark",
  ]);
  const unnamed = tokensDesign({ light: {}, dark: {} });
  assert.deepEqual(
    compileDesign([...dms.sources, dark, unnamed], dms).colorModes,
    ["dark"],
  );
});
