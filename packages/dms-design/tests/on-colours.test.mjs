import assert from "node:assert/strict";
import test from "node:test";
import { compileDesign, dmsDefaultDesign } from "../dist/index.js";
import { contextValues } from "./helpers/cascade.mjs";
import { wcagContrast } from "./helpers/contrast.mjs";
import { blockOf, issuesOf, srgb, tokensDesign } from "./helpers/designs.mjs";

const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];

const SOLID_FILLS = {
  "--ui-on-primary": "--dms-accent-fill",
  "--ui-on-secondary": "--ui-color-secondary-400",
  "--ui-on-success": "--ui-color-success-500",
  "--ui-on-info": "--ui-color-info-400",
  "--ui-on-warning": "--ui-color-warning-400",
  "--ui-on-error": "--ui-color-error-500",
};

/**
 * @param {(step: number) => readonly number[]} lch
 */
const oklchPalette = (lch) =>
  Object.fromEntries(
    STEPS.map((step) => [
      step,
      {
        $type: "color",
        $value: { colorSpace: "oklch", components: lch(step) },
      },
    ]),
  );

const midnight = () =>
  oklchPalette((step) =>
    step === 400 ? [0.32, 0.12, 265] : [1 - step / 1050, 0.1, 265],
  );

const lime = () => oklchPalette((step) => [0.99 - step / 1400, 0.2, 128]);

/**
 * @param {Record<string, object>} palette
 * @param {object} [rest]
 */
const brand = (palette, rest = {}) =>
  tokensDesign({
    theme: { roles: { primary: "brand" } },
    base: { color: { brand: palette } },
    ...rest,
  });

/**
 * @param {Readonly<Record<string, string>>} values
 * @param {string} scheme
 */
const assertReadable = (values, scheme) => {
  for (const [ink, fill] of [
    ...Object.entries(SOLID_FILLS),
    ["--dms-accent-on-fill", "--dms-accent-fill"],
  ]) {
    const inkValue = values[ink];
    const fillValue = values[fill];
    assert.ok(
      inkValue !== undefined && fillValue !== undefined,
      `${scheme} ${ink}`,
    );
    const ratio = wcagContrast(inkValue, fillValue);
    assert.ok(
      ratio >= 4.5,
      `${scheme} ${ink} ${inkValue} on ${fill} ${fillValue} reads at ${ratio.toFixed(2)}:1`,
    );
  }
};

await test("text on each role's solid fill reads at 4.5:1 or more in light and in dark, for the DMS default, a pale brand and a dark brand; an ink fixed to the role's 950 mixed with black, which reads at 1.96:1 on a dark 400, fails it", () => {
  const dms = dmsDefaultDesign();
  for (const sources of [
    dms.sources,
    [...dms.sources, brand(lime())],
    [...dms.sources, brand(midnight())],
  ]) {
    const { resolved } = compileDesign(sources, dms);
    assertReadable(resolved.light, "light");
    assertReadable(resolved.dark, "dark");
  }
});

await test("the ink is chosen per scheme and written in the block of that scheme, the role's own palette first: a brand dark in light and pale in dark gets its 50 in light and the DMS dark ink in dark; a compiler that chooses once for both schemes fails it", () => {
  const dms = dmsDefaultDesign();
  const dusk = brand(midnight(), {
    light: {},
    dark: {
      color: { brand: { 400: { $type: "color", $value: srgb("#9fe8f0") } } },
    },
  });
  const { css, resolved } = compileDesign([...dms.sources, dusk], dms);
  const values = contextValues(css, "--dms-accent-on-fill");
  assert.equal(values.light, "var(--ui-color-primary-50)");
  assert.equal(
    values.dark,
    "color-mix(in srgb, var(--ui-color-primary-950) 50%, black)",
  );
  assert.equal(
    values["a .dark part of a light page"],
    "color-mix(in srgb, var(--ui-color-primary-950) 50%, black)",
  );
  assert.equal(
    contextValues(css, "--ui-on-primary").dark,
    "var(--dms-accent-on-fill)",
  );
  assertReadable(resolved.light, "light");
  assertReadable(resolved.dark, "dark");
});

await test("the ink is chosen per contrast context too: a pale brand whose increased contrast darkens its 400 gets its 50 there, at 4.5:1 or more, and keeps its dark ink at normal contrast; a compiler that carries the normal-contrast ink into increased contrast, at 1.25:1, fails it", () => {
  const dms = dmsDefaultDesign();
  const deep400 = {
    color: {
      brand: {
        400: {
          $type: "color",
          $value: { colorSpace: "oklch", components: [0.3, 0.12, 265] },
        },
      },
    },
  };
  const { css, resolved } = compileDesign(
    [...dms.sources, brand(lime(), { normal: {}, increased: deep400 })],
    dms,
  );
  const darkInk = "color-mix(in srgb, var(--ui-color-primary-950) 50%, black)";
  const values = contextValues(css, "--dms-accent-on-fill");
  assert.equal(values.light, darkInk);
  assert.equal(values.dark, darkInk);
  assert.equal(
    values["light, increased contrast"],
    "var(--ui-color-primary-50)",
  );
  assert.equal(
    values["dark, increased contrast"],
    "var(--ui-color-primary-50)",
  );
  const asIncreased = compileDesign(
    [...dms.sources, brand({ ...lime(), ...deep400.color.brand })],
    dms,
  ).resolved;
  for (const [values, increased] of [
    [resolved.light, asIncreased.light],
    [resolved.dark, asIncreased.dark],
  ]) {
    const fill = increased["--dms-accent-fill"] ?? "";
    assert.ok(wcagContrast(values["--ui-color-primary-50"] ?? "", fill) >= 4.5);
    assert.ok(wcagContrast(values["--dms-accent-on-fill"] ?? "", fill) < 4.5);
  }
});

await test("the DMS default keeps its inks where they read, and takes black on the red 500 where its 950 and its 50 do not; a compiler that keeps white on red, at 3.8:1, fails it", () => {
  const dms = dmsDefaultDesign();
  const { css, resolved } = compileDesign(dms.sources, dms);
  const light = contextValues(css, "--dms-accent-on-fill");
  assert.equal(
    light.light,
    "color-mix(in srgb, var(--ui-color-primary-950) 50%, black)",
  );
  assert.equal(light.dark, light.light);
  assert.equal(resolved.light["--dms-accent-on-fill"], "#03171b");
  assert.equal(
    contextValues(css, "--ui-on-secondary").light,
    "var(--ui-color-secondary-950)",
  );
  assert.equal(contextValues(css, "--ui-on-error").light, "#000000");
});

await test("when neither end of the role's palette reads on its fill, the ink is black or white, whichever reads better, always at 4.5:1 or more; a compiler that keeps the best palette ink below AA fails it", () => {
  const dms = dmsDefaultDesign();
  const grey = Object.fromEntries(
    STEPS.map((step) => [step, { $type: "color", $value: srgb("#777777") }]),
  );
  const { css, resolved } = compileDesign([...dms.sources, brand(grey)], dms);
  assert.equal(contextValues(css, "--dms-accent-on-fill").light, "#000000");
  assert.ok(
    wcagContrast(resolved.light["--dms-accent-on-fill"] ?? "", "#777777") >=
      4.5,
  );
});

await test("a token of an on-colour's variable is the project's own ink and wins in every scheme, white on a pale fill included; a compiler that replaces it by the chosen ink fails it", () => {
  const dms = dmsDefaultDesign();
  const own = tokensDesign({
    base: { ui: { "on-primary": { $type: "color", $value: srgb("#ffffff") } } },
  });
  const { css, resolved } = compileDesign([...dms.sources, own], dms);
  assert.equal(resolved.light["--ui-on-primary"], "#ffffff");
  assert.equal(resolved.dark["--ui-on-primary"], "#ffffff");
  assert.equal(contextValues(css, "--ui-on-primary").dark, "#ffffff");
});

await test("a role palette that lacks a step from 50 to 950 is an issue that names the role, the palette and the missing steps, in light or in dark, a step declared in light also serving dark as the CSS cascade does; a compiler that drops the role's variables, leaving the accent fill and its ink out of the e-mail values, fails it", () => {
  const dms = dmsDefaultDesign();
  const only500 = tokensDesign({
    theme: { roles: { primary: "brand" } },
    base: {
      color: { brand: { 500: { $type: "color", $value: srgb("#336699") } } },
    },
  });
  assert.deepEqual(
    issuesOf(() => compileDesign([...dms.sources, only500], dms)),
    [
      {
        file: "theme.json",
        path: "roles.primary",
        message:
          "points at the palette brand, which lacks the steps 50, 100, 200, 300, 400, 600, 700, 800, 900, 950 in light and dark: a role palette holds every step from 50 to 950, which Nuxt UI and the DMS read",
      },
    ],
  );
  const { 950: darkOnly, ...rest } = midnight();
  const lightGap = brand(rest, {
    light: {},
    dark: { color: { brand: { 950: darkOnly } } },
  });
  assert.deepEqual(
    issuesOf(() => compileDesign([...dms.sources, lightGap], dms)).map(
      ({ message }) => message,
    ),
    [
      "points at the palette brand, which lacks the steps 950 in light: a role palette holds every step from 50 to 950, which Nuxt UI and the DMS read",
    ],
  );
});

await test("an on-colour whose translucent fill has no card surface or canvas to be read on is an issue that says to declare the ink, and a token of the ink wins; a compiler that writes an ink it could not check fails it", () => {
  const dms = dmsDefaultDesign();
  const veiled = tokensDesign({
    base: {
      dms: { "accent-fill": { $type: "color", $value: srgb("#336699", 0.5) } },
    },
  });
  const { "--dms-surface-card": _card, ...publicFormulas } = dms.publicFormulas;
  const bare = { ...dms, choiceFormulas: undefined, publicFormulas };
  assert.deepEqual(
    issuesOf(() => compileDesign([...dms.sources, veiled], bare)).map(
      ({ path }) => path,
    ),
    ["onColours.--dms-accent-on-fill"],
  );
  const own = tokensDesign({
    base: {
      dms: { "accent-on-fill": { $type: "color", $value: srgb("#ffffff") } },
    },
  });
  assert.equal(
    compileDesign([...dms.sources, veiled, own], bare).resolved.light[
      "--dms-accent-on-fill"
    ],
    "#ffffff",
  );
});

await test("a translucent fill is read on the card surface, whatever the DMS default draws behind it: the DMS default compiles it with no issue and an ink that reads on the fill over the page; a compiler that keeps the issue for every translucent fill fails it", () => {
  const dms = dmsDefaultDesign();
  const veiled = tokensDesign({
    base: {
      dms: { "accent-fill": { $type: "color", $value: srgb("#336699", 0.5) } },
    },
  });
  const { resolved } = compileDesign([...dms.sources, veiled], dms);
  assert.equal(resolved.dark["--dms-accent-on-fill"], "#e6fbfc");
  assert.equal(resolved.light["--dms-accent-on-fill"], "#03171b");
});

const hexes = (/** @type {string} */ text) =>
  text.match(/#[0-9a-f]{6}/gu) ?? [];

/**
 * @param {string} primaryFill
 * @param {object} [base]
 * @param {object} [roles]
 */
const withFill = (primaryFill, base = {}, roles = {}) => {
  const dms = dmsDefaultDesign();
  return compileDesign(
    [
      ...dms.sources,
      tokensDesign({
        theme: { roles, components: { button: { "*": { primaryFill } } } },
        base,
      }),
    ],
    dms,
  );
};

await test("under a gradient fill the ink reads at 4.5:1 on the fill and on every stop of the image: the DMS default keeps its ink where the accent gradient is violet, and still reads on each surface; an ink chosen on the fill alone is the same here, so this fails only a compiler that mixes the surfaces up", () => {
  const solid = withFill("solid");
  const gradient = withFill("gradient");
  for (const scheme of /** @type {const} */ (["light", "dark"])) {
    const values = gradient.resolved[scheme];
    assert.equal(
      values["--dms-accent-on-fill"],
      solid.resolved[scheme]["--dms-accent-on-fill"],
    );
    for (const surface of [
      values["--dms-accent-fill"] ?? "",
      ...hexes(values["--dms-accent-fill-image"] ?? ""),
    ]) {
      assert.ok(
        wcagContrast(values["--dms-accent-on-fill"] ?? "", surface) >= 4.5,
        `${scheme} ${surface}`,
      );
    }
  }
});

await test("a gradient that ends on a dark colour moves the ink off the one the fill alone reads on: the pale accent keeps its dark ink as a solid and takes the ink that reads better across the gradient, black or white, under gradient and glow; a compiler that chooses on the fill only fails it", () => {
  const dusk = { color: { dusk: midnight() } };
  const roles = { secondary: "dusk" };
  const solid = withFill("solid", dusk, roles);
  const worst = (
    /** @type {import("../dist/index.js").CompiledDesign} */ result,
    /** @type {string} */ ink,
  ) =>
    Math.min(
      ...[
        result.resolved.light["--dms-accent-fill"] ?? "",
        ...hexes(result.resolved.light["--dms-accent-fill-image"] ?? ""),
      ].map((surface) => wcagContrast(ink, surface)),
    );
  assert.equal(solid.resolved.light["--dms-accent-on-fill"], "#03171b");
  for (const fill of ["gradient", "glow"]) {
    const result = withFill(fill, dusk, roles);
    const ink = result.resolved.light["--dms-accent-on-fill"] ?? "";
    assert.ok(["#000000", "#ffffff"].includes(ink), `${fill} ${ink}`);
    assert.ok(
      worst(result, ink) > worst(result, "#03171b"),
      `${fill} reads better than the solid ink across the gradient`,
    );
    assert.equal(
      result.resolved.light["--ui-on-primary"],
      result.resolved.light["--dms-accent-on-fill"],
    );
  }
});

await test("a translucent stop is read over the fill, not on its own: a stop of black at 90 percent darkens the pale accent to #081617, so the dark ink is dropped for white, while the same stop at 0 percent changes nothing; a compiler that reads the stop's colour without its alpha, or ignores the image, fails it", () => {
  const stops = (/** @type {number} */ alpha) => ({
    dms: {
      "accent-gradient": {
        $type: "gradient",
        $value: [
          { color: srgb("#4dd9e6"), position: 0 },
          { color: srgb("#000000", alpha), position: 1 },
        ],
      },
    },
  });
  const dark = withFill("gradient", stops(0.9));
  assert.equal(dark.resolved.light["--dms-accent-on-fill"], "#ffffff");
  assert.equal(
    withFill("solid", stops(0.9)).resolved.light["--dms-accent-on-fill"],
    "#03171b",
  );
  const clear = withFill("gradient", stops(0));
  assert.equal(clear.resolved.light["--dms-accent-on-fill"], "#03171b");
});

await test("an ink that reads at both stops of the gradient but dips between them is not written: on red to green the dark ink reads above 4.5:1 on each stop and below it a little way between, so the compiler falls back to black, the better worst ratio, which stays under 4.5:1; a compiler that reads the stops only keeps the dark ink", () => {
  const redToGreen = {
    dms: {
      "accent-gradient": {
        $type: "gradient",
        $value: [
          { color: srgb("#ff0000"), position: 0 },
          { color: srgb("#00ff00"), position: 1 },
        ],
      },
    },
  };
  const result = withFill("gradient", redToGreen);
  for (const scheme of /** @type {const} */ (["light", "dark"])) {
    assert.equal(result.resolved[scheme]["--dms-accent-on-fill"], "#000000");
  }
  const solid = withFill("solid", redToGreen).resolved.light;
  const dark = solid["--dms-accent-on-fill"] ?? "";
  assert.notEqual(dark, "#000000");
  assert.ok(wcagContrast(dark, "#ff0000") >= 4.5, "reads on the red stop");
  assert.ok(wcagContrast(dark, "#00ff00") >= 4.5, "reads on the green stop");
});

await test("an image whose stop colours cannot be read is an issue that names the on-colour's variable, the image and the blocks, and asks for a token of the variable, which then wins; a compiler that skips the stop, or throws something other than a DesignError, fails it", () => {
  const dms = dmsDefaultDesign();
  const unreadable = {
    ...dms,
    onColours: {
      ...dms.onColours,
      "--dms-accent-on-fill": {
        ...dms.onColours["--dms-accent-on-fill"],
        image: "url(https://example.com/x.png)",
      },
    },
  };
  const issues = issuesOf(() => compileDesign(dms.sources, unreadable));
  assert.equal(issues.length, 1);
  assert.equal(issues[0]?.path, "onColours.--dms-accent-on-fill");
  assert.match(
    issues[0]?.message ?? "",
    /its image, url\(https:\/\/example\.com\/x\.png\), has no gradient with readable stop colors in light, dark, light-increased-contrast, dark-increased-contrast, so no ink can be chosen by contrast: declare a token of --dms-accent-on-fill/u,
  );
  const own = tokensDesign({
    base: {
      dms: { "accent-on-fill": { $type: "color", $value: srgb("#ffffff") } },
    },
  });
  assert.equal(
    compileDesign([...dms.sources, own], unreadable).resolved.light[
      "--dms-accent-on-fill"
    ],
    "#ffffff",
  );
});

await test("under a .dark that is not on the root, the text on the accent fill and the stops of its gradient read the dark fill; a compiler that declares them on the root alone hands down the values light computed there and fails it", () => {
  const { sources, ...layer } = dmsDefaultDesign();
  const dark = blockOf(compileDesign(sources, layer).css, ".dark");
  assert.equal(dark.get("--ui-on-primary"), "var(--dms-accent-on-fill)");
  assert.equal(
    dark.get("--dms-accent-gradient"),
    "var(--dms-accent-fill) 0%, var(--ui-color-secondary-400) 100%",
  );
});
