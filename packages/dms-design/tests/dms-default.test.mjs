import assert from "node:assert/strict";
import test from "node:test";
import { compileDesign, dmsDefaultDesign } from "../dist/index.js";
import { blockOf, tokensDesign } from "./helpers/designs.mjs";
import {
  appConfigColors,
  coverageFindings,
  layoutDeclarations,
} from "./helpers/layout.mjs";

const NO_GLOW_IN_LIGHT =
  "none: light draws no glow, and no DTCG type holds the keyword; dark derives its glow from primary";
const ICON_ASSET =
  "the shape of the warning icon the field error line masks in its own ink: an asset, not a design value";

/** @type {Partial<Record<import("./helpers/layout.mjs").NotTokenKey, import("./helpers/layout.mjs").NotToken>>} */
const NOT_TOKENS = {
  "light --ui-radius": {
    kept: "formula",
    reason:
      "a third of 0.5rem has no exact decimal, so the DMS keeps calc(0.5rem / 1.5); a project sets the radius with a ui.radius token",
  },
  "light --dms-chart-4": {
    kept: "formula",
    reason:
      "amber mixed with white gives channels that are not whole numbers (247 177.4 59.8), which a token would round",
  },
  "light --dms-canvas-glow": { kept: "formula", reason: NO_GLOW_IN_LIGHT },
  "light --dms-stage-glow": { kept: "formula", reason: NO_GLOW_IN_LIGHT },
  "light --dms-icon-warning-circle": { kept: "layout", reason: ICON_ASSET },
};

const DATA_PALETTE =
  "the data palette: categorical colors for series, segments and tiers, which no view reads yet";
const TEXT_STEP =
  "a text step of the approved scale that Tailwind lacks, which no class uses yet";
const RADIUS =
  "a Nuxt UI radius that Nuxt UI only inlines into its classes, declared so a <style> block can read it";
const SCRIM =
  "an on-media scrim, which no view reads yet: overlays on pictures write black and white today";
const ON_COLOUR =
  "text on a role's solid fill, chosen by contrast at compile time, which no view reads yet: the theme writes each role's 950, or white on error, today";
const HALO =
  "a small halo, which no view reads yet: controls write shadow-[0_0_0_3px_…] today";

/** @type {Partial<Record<`--${string}`, string>>} */
const ADDED = {};
for (const slot of [1, 2, 3, 4, 5, 6, 7, 8]) {
  ADDED[`--dms-data-${slot}`] = DATA_PALETTE;
}
for (const step of ["3xs", "2xs", "md"]) {
  ADDED[`--text-${step}`] = TEXT_STEP;
  ADDED[`--text-${step}--line-height`] = TEXT_STEP;
}
for (const step of ["xs", "sm", "md", "lg", "xl"]) {
  ADDED[`--radius-${step}`] = RADIUS;
}
for (const variable of [
  "--dms-scrim",
  "--dms-scrim-strong",
  "--dms-on-scrim",
  "--dms-scrim-light",
  "--dms-on-scrim-light",
]) {
  ADDED[variable] = SCRIM;
}
for (const role of [
  "primary",
  "secondary",
  "success",
  "info",
  "warning",
  "error",
]) {
  ADDED[`--ui-on-${role}`] = ON_COLOUR;
}
for (const variable of ["--dms-halo-accent-sm", "--dms-halo-error-sm"]) {
  ADDED[variable] = HALO;
}

await test("the DMS default compiles to the variables the dashboard's stylesheets declare today: each fixed value from a token, each formula verbatim, and nothing else but the per-theme values its contrast modifier aliases and the variables it adds, each classified with why; a default that drops, changes or adds a value fails it", () => {
  assert.deepEqual(
    coverageFindings(
      layoutDeclarations(),
      dmsDefaultDesign(),
      NOT_TOKENS,
      ADDED,
    ),
    [],
  );
});

await test("a stylesheet change the DMS default does not follow, or an added variable a stylesheet declares or the default does not compile, is one finding that names the variable; a coverage that checks only the values it already knows passes these", () => {
  const dms = dmsDefaultDesign();
  const declarations = layoutDeclarations();
  /**
   * @param {string} block
   * @param {string} variable
   * @param {string} value
   */
  const changed = (block, variable, value) =>
    declarations.map((declaration) =>
      declaration.block === block && declaration.variable === variable
        ? { ...declaration, value }
        : declaration,
    );
  /** @type {{ declarations: import("./helpers/layout.mjs").Declaration[], finding: string }[]} */
  const cases = [
    {
      declarations: [
        ...declarations,
        {
          file: "main.css",
          block: "light",
          variable: "--dms-data-1",
          value: "#1ba2af",
        },
      ],
      finding: `--dms-data-1: classified as added (${DATA_PALETTE}), yet main.css declares it`,
    },
    {
      declarations: [
        ...declarations,
        {
          file: "main.css",
          block: "light",
          variable: "--dms-new",
          value: "#123456",
        },
      ],
      finding:
        "main.css light --dms-new: no token of the DMS default declares the fixed value #123456: add one, or classify it with where it lives and why",
    },
    {
      declarations: [
        ...declarations,
        {
          file: "main.css",
          block: "outside .dms-card",
          variable: "--dms-card-gap",
          value: "4px",
        },
      ],
      finding:
        "main.css outside .dms-card --dms-card-gap: no token of the DMS default declares the fixed value 4px: add one, or classify it with where it lives and why",
    },
    {
      declarations: changed("light", "--ui-bg", "#fefefe"),
      finding:
        "main.css light --ui-bg: the stylesheet declares #fefefe, the DMS default compiles #ffffff",
    },
    {
      declarations: changed(
        "light",
        "--ui-primary",
        "var(--ui-color-primary-600)",
      ),
      finding:
        "main.css light --ui-primary: the stylesheet declares var(--ui-color-primary-600), the DMS default compiles var(--ui-color-primary-800)",
    },
    {
      declarations: declarations.filter(
        ({ variable }) => variable !== "--dms-icon-warning-circle",
      ),
      finding: `light --dms-icon-warning-circle: classified (${ICON_ASSET}) but no stylesheet declares it`,
    },
  ];
  for (const { declarations: stylesheets, finding } of cases) {
    assert.deepEqual(coverageFindings(stylesheets, dms, NOT_TOKENS, ADDED), [
      finding,
    ]);
  }
  assert.deepEqual(
    coverageFindings(declarations, dms, NOT_TOKENS, {
      ...ADDED,
      "--dms-data-9": DATA_PALETTE,
    }),
    [
      `--dms-data-9: classified as added (${DATA_PALETTE}) but the DMS default does not compile it`,
    ],
  );
});

await test("a project points the assistant at another role and the assistant formulas follow it, with no formula of its own; formulas that name secondary themselves fail it", () => {
  const dms = dmsDefaultDesign();
  const project = tokensDesign({
    theme: { inputRoles: { assistant: "success" } },
  });
  const css = compileDesign([...dms.sources, project], dms).css;
  for (const [selector, step] of [
    [":root", "600"],
    [".dark", "400"],
  ]) {
    const assistant = [...blockOf(css, selector)].filter(([variable]) =>
      variable.startsWith("--dms-assistant-"),
    );
    assert.equal(assistant.length, 3);
    for (const [variable, value] of assistant) {
      assert.match(
        value,
        new RegExp(`var\\(--ui-color-success-${step}\\)`, "u"),
        variable,
      );
    }
  }
});

await test("the DMS default points each role at the palette app.config gives the dashboard today; roles that drift from the dashboard fail it", () => {
  const dms = dmsDefaultDesign();
  assert.deepEqual(compileDesign(dms.sources, dms).uiColors, appConfigColors());
});
