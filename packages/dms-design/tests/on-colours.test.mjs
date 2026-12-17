import assert from "node:assert/strict";
import test from "node:test";
import { compileDesign, dmsDefaultDesign } from "../dist/index.js";
import { contextValues } from "./helpers/cascade.mjs";
import { wcagContrast } from "./helpers/contrast.mjs";
import { issuesOf, srgb, tokensDesign } from "./helpers/designs.mjs";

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

await test("an on-colour whose fill has no opaque value is an issue that says to declare the ink, for the accent fill and for the sidebar's active fill that follows it; a compiler that writes an ink it could not check fails it", () => {
  const dms = dmsDefaultDesign();
  const veiled = tokensDesign({
    base: {
      dms: { "accent-fill": { $type: "color", $value: srgb("#336699", 0.5) } },
    },
  });
  assert.deepEqual(
    issuesOf(() => compileDesign([...dms.sources, veiled], dms)).map(
      ({ path }) => path,
    ),
    ["onColours.--dms-accent-on-fill", "onColours.--dms-sidebar-on-active"],
  );
});
