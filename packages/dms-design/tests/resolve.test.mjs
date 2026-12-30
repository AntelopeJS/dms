import assert from "node:assert/strict";
import test from "node:test";
import { readDesign, resolveDesign } from "../dist/index.js";
import {
  fixtureFolder,
  issuesOf,
  sorted,
  srgb,
  tokensDesign,
} from "./helpers/designs.mjs";

const LIGHT = { theme: "light", contrast: "normal" };
const DARK = { theme: "dark", contrast: "normal" };
const DARK_INCREASED = { theme: "dark", contrast: "increased" };

const dmsDefault = tokensDesign({
  base: {
    font: { $type: "fontFamily", sans: { $value: ["Geist", "sans-serif"] } },
  },
  light: {
    font: { sans: { $type: "fontFamily", $value: ["Geist", "sans-serif"] } },
    ui: { bg: { $type: "color", $value: srgb("#ffffff") } },
  },
  dark: { ui: { bg: { $type: "color", $value: srgb("#10151a") } } },
});

await test("a project base token beats a DMS context that redeclares it, in every context; a resolver that applies the DMS contexts after the project base fails it", () => {
  const project = tokensDesign({
    base: {
      font: { sans: { $type: "fontFamily", $value: ["Georgia", "serif"] } },
    },
  });
  for (const input of [LIGHT, DARK]) {
    const tokens = resolveDesign([dmsDefault, project], input);
    assert.equal(tokens.get("font.sans")?.css, '"Georgia", serif');
  }
  assert.equal(
    resolveDesign([dmsDefault, project], DARK).get("ui.bg")?.css,
    "#10151a",
  );
});

await test("a later token replaces an earlier one of the same path whole, type included; a resolver that merges token objects fails it", () => {
  const project = tokensDesign({
    base: {
      ui: {
        bg: { $value: "{ui.surface}" },
        surface: { $type: "color", $value: srgb("#fafafa") },
      },
    },
  });
  const tokens = resolveDesign([dmsDefault, project], LIGHT);
  assert.equal(tokens.get("ui.bg")?.css, "#fafafa");
  assert.equal(tokens.get("ui.bg")?.variable, "--ui-bg");
});

await test("an alias follows a chain to its value, per input; a resolver that keeps the alias text or resolves once for every input fails it", () => {
  const design = tokensDesign({
    base: { accent: { $value: "{ui.ink}" } },
    light: { ui: { ink: { $value: "{palette.dark}" } } },
    dark: { ui: { ink: { $value: "{palette.light}" } } },
  });
  const palette = tokensDesign({
    base: {
      palette: {
        $type: "color",
        dark: { $value: srgb("#111111") },
        light: { $value: srgb("#eeeeee") },
      },
    },
  });
  assert.equal(
    resolveDesign([palette, design], LIGHT).get("accent")?.css,
    "#111111",
  );
  assert.equal(
    resolveDesign([palette, design], DARK).get("accent")?.css,
    "#eeeeee",
  );
  assert.equal(
    resolveDesign([palette, design], DARK).get("accent")?.type,
    "color",
  );
});

await test("increased contrast in dark resolves over the dark theme; a resolver that ignores one axis fails it", () => {
  const design = readDesign(fixtureFolder("maison-ocre"));
  assert.ok(design !== undefined);
  assert.equal(resolveDesign([design], DARK).get("ui.text")?.css, "#e7e0d6");
  assert.equal(
    resolveDesign([design], DARK_INCREASED).get("ui.text")?.css,
    "#faf8f5",
  );
});

await test("an alias cycle, a missing target and a target of another type are errors at the aliasing token; a resolver that returns undefined silently fails it", () => {
  const issues = issuesOf(() =>
    resolveDesign(
      [
        tokensDesign({
          base: {
            loop: { a: { $value: "{loop.b}" }, b: { $value: "{loop.a}" } },
            lost: { $type: "color", $value: "{nowhere}" },
            size: { $type: "dimension", $value: { value: 1, unit: "px" } },
            wrong: { $type: "color", $value: "{size}" },
          },
        }),
      ],
      LIGHT,
    ),
  );
  assert.deepEqual(
    sorted(issues.map(({ path, message }) => `${path}: ${message}`)),
    [
      "loop.a: is part of an alias cycle: loop.a -> loop.b -> loop.a",
      "lost: {nowhere} names no token",
      "wrong: {size} is a dimension token where a color is expected",
    ],
  );
});

const COMPOSITES = {
  ink: { $type: "color", $value: srgb("#0b1114") },
  one: { $type: "dimension", $value: { value: 1, unit: "px" } },
  fast: { $type: "duration", $value: { value: 150, unit: "ms" } },
  ring: {
    $type: "shadow",
    $value: [
      {
        color: srgb("#0b1114", 0.25),
        offsetX: "{one}",
        offsetY: "{one}",
        blur: { value: 0, unit: "px" },
        spread: "{one}",
        inset: true,
      },
    ],
  },
  card: {
    $type: "shadow",
    $value: [
      "{ring}",
      {
        color: "{ink}",
        offsetX: { value: 0, unit: "px" },
        offsetY: "{one}",
        blur: { value: 2, unit: "px" },
        spread: { value: 0, unit: "px" },
      },
    ],
  },
  line: {
    $type: "border",
    $value: { color: "{ink}", width: "{one}", style: "dashed" },
  },
  fade: {
    $type: "transition",
    $value: {
      duration: "{fast}",
      delay: { value: 0, unit: "ms" },
      timingFunction: [0.2, 0, 0, 1],
    },
  },
};

await test("aliases inside composite values resolve to their targets; a resolver that only resolves whole values fails it", () => {
  const tokens = resolveDesign([tokensDesign({ base: COMPOSITES })], LIGHT);
  const css = Object.fromEntries(
    [...tokens].map(([path, token]) => [path, token.css]),
  );
  assert.equal(css["ring"], "inset 1px 1px 0px 1px rgb(11 17 20 / 0.25)");
  assert.equal(
    css["card"],
    "inset 1px 1px 0px 1px rgb(11 17 20 / 0.25), 0px 1px 2px 0px #0b1114",
  );
  assert.equal(css["line"], "1px dashed #0b1114");
  assert.equal(css["fade"], "150ms cubic-bezier(0.2, 0, 0, 1) 0ms");
});

await test("an alias inside a composite must name a token of the part's type; a resolver that takes any target fails it", () => {
  const broken = {
    ...COMPOSITES,
    broken: {
      $type: "border",
      $value: { color: "{one}", width: "{one}", style: "solid" },
    },
  };
  const issues = issuesOf(() =>
    resolveDesign([tokensDesign({ base: broken })], LIGHT),
  );
  assert.deepEqual(
    issues.map(({ path, message }) => `${path}: ${message}`),
    ["broken: {one} is a dimension token where a color is expected"],
  );
});

await test("every composite part type resolves aliases and refuses targets of another type: color, dimension, duration, cubicBezier, number and strokeStyle", () => {
  const base = {
    ...COMPOSITES,
    ease: { $type: "cubicBezier", $value: [0.4, 0, 0.2, 1] },
    style: { $type: "strokeStyle", $value: "dotted" },
    half: { $type: "number", $value: 0.5 },
    fullTransition: {
      $type: "transition",
      $value: { duration: "{fast}", delay: "{fast}", timingFunction: "{ease}" },
    },
    styledBorder: {
      $type: "border",
      $value: { color: "{ink}", width: "{one}", style: "{style}" },
    },
    aliasedGradient: {
      $type: "gradient",
      $value: [
        { color: "{ink}", position: 0 },
        { color: srgb("#ffffff"), position: "{half}" },
      ],
    },
  };
  const resolved = resolveDesign([tokensDesign({ base })], LIGHT);
  assert.equal(
    resolved.get("fullTransition")?.css,
    "150ms cubic-bezier(0.4, 0, 0.2, 1) 150ms",
  );
  assert.equal(resolved.get("styledBorder")?.css, "1px dotted #0b1114");
  assert.equal(resolved.get("aliasedGradient")?.css, "#0b1114 0%, #ffffff 50%");
  const wrong = issuesOf(() =>
    resolveDesign(
      [
        tokensDesign({
          base: {
            ...base,
            badDuration: {
              $type: "transition",
              $value: {
                duration: "{one}",
                delay: "{ink}",
                timingFunction: "{fast}",
              },
            },
            badBorder: {
              $type: "border",
              $value: { color: "{ink}", width: "{fast}", style: "{one}" },
            },
            badGradient: {
              $type: "gradient",
              $value: [
                { color: "{one}", position: 0 },
                { color: srgb("#ffffff"), position: "{ink}" },
              ],
            },
          },
        }),
      ],
      LIGHT,
    ),
  );
  assert.deepEqual(
    sorted(wrong.map(({ path, message }) => `${path}: ${message}`)),
    [
      "badBorder: {fast} is a duration token where a dimension is expected",
      "badBorder: {one} is a dimension token where a strokeStyle is expected",
      "badDuration: {fast} is a duration token where a cubicBezier is expected",
      "badDuration: {ink} is a color token where a duration is expected",
      "badDuration: {one} is a dimension token where a duration is expected",
      "badGradient: {ink} is a color token where a number is expected",
      "badGradient: {one} is a dimension token where a color is expected",
    ],
  );
});

await test("a path that is a token in one source and a group in another is an error; a resolver that keeps both fails it", () => {
  const issues = issuesOf(() =>
    resolveDesign(
      [
        tokensDesign({ base: { brand: { $type: "number", $value: 1 } } }),
        tokensDesign({
          base: { brand: { tone: { $type: "number", $value: 2 } } },
        }),
      ],
      LIGHT,
    ),
  );
  assert.deepEqual(
    issues.map(({ path }) => path),
    ["brand.tone"],
  );
});

await test("an alias without a type takes its target's, whatever type its group gives; a reader that hands the group's type to the alias refuses it and fails it", () => {
  const design = tokensDesign({
    base: {
      size: { $type: "dimension", a: { $value: { value: 4, unit: "px" } } },
      mix: { $type: "color", x: { $value: "{size.a}" } },
    },
  });
  const token = resolveDesign([design], LIGHT).get("mix.x");
  assert.equal(token?.type, "dimension");
  assert.equal(token?.css, "4px");
});

await test("a negative shadow blur or border width is refused, written out or through an alias, while an offset and a spread may be negative; a resolver that compiles it writes a declaration browsers drop and fails it", () => {
  const px = (/** @type {number} */ value) => ({ value, unit: "px" });
  const less = { $type: "dimension", $value: px(-4) };
  const layer = {
    color: srgb("#000000"),
    offsetX: px(-1),
    offsetY: px(0),
    blur: px(0),
    spread: px(-2),
  };
  const line = { color: srgb("#000000"), width: px(1), style: "solid" };
  const shadow = (/** @type {object} */ value) => ({
    $type: "shadow",
    $value: value,
  });
  const border = (/** @type {object} */ value) => ({
    $type: "border",
    $value: value,
  });
  const issuesIn = (/** @type {object} */ base) =>
    issuesOf(() => resolveDesign([tokensDesign({ base })], LIGHT)).map(
      ({ path, message }) => [path, message],
    );
  const blur = "a shadow blur cannot be negative";
  const width = "a border width cannot be negative";
  assert.deepEqual(
    issuesIn({
      one: shadow({ ...layer, blur: px(-4) }),
      two: shadow([layer, { ...layer, blur: px(-4) }]),
      edge: border({ ...line, width: px(-1) }),
    }).map(([, message]) => message),
    [blur, blur, width],
  );
  assert.deepEqual(
    issuesIn({
      less,
      one: shadow({ ...layer, blur: "{less}" }),
      edge: border({ ...line, width: "{less}" }),
    }),
    [
      ["edge", width],
      ["one", blur],
    ],
  );
  assert.equal(
    resolveDesign([tokensDesign({ base: { fine: shadow(layer) } })], LIGHT).get(
      "fine",
    )?.css,
    "-1px 0px 0px -2px #000000",
  );
});
