import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { compileDesign, dmsDefaultDesign } from "../dist/index.js";
import { blockOf, palette, srgb, tokensDesign } from "./helpers/designs.mjs";

/**
 * @param {string} colorSpace
 * @param {readonly (number | "none")[]} components
 * @param {{ alpha?: number, hex?: string }} [rest]
 */
const color = (colorSpace, components, rest = {}) => ({
  $type: "color",
  $value: { colorSpace, components, ...rest },
});

/**
 * @param {Record<string, string>} formulas
 * @param {object} [base]
 */
const mixed = (formulas, base = {}) =>
  compileDesign([tokensDesign({ base })], { formulas: { light: formulas } })
    .resolved.light;

const terracotta = () =>
  tokensDesign({
    theme: { roles: { primary: "terracotta" } },
    base: {
      color: {
        terracotta: palette((step) => (step === 950 ? "#2a1006" : "#e07a4f")),
      },
    },
  });

await test("resolved colors are sRGB, from the hex fallback of another color space or else its conversion clipped to the gamut, while the CSS keeps the source text; a compiler that copies the CSS text, which Gmail drops with every inline style of the element, fails it", () => {
  const compiled = compileDesign([
    tokensDesign({
      base: {
        "oklch-red": color(
          "oklch",
          [0.6279553606145516, 0.2576833077361, 29.2338851923426],
        ),
        "lab-red": color(
          "lab",
          [54.29054294696968, 80.80492033462421, 69.89098825896275],
        ),
        "p3-red": color("display-p3", [1, 0, 0]),
        "hsl-green": color("hsl", [120, 100, 25]),
        violet: color("oklch", [0.606, 0.25, 292.717]),
        "oklch-gray": color("oklch", [0.5, "none", "none"]),
        fallback: color("oklch", [0.5, 0.1, 200], { hex: "#123456" }),
        veil: { $type: "color", $value: srgb("#0b1114", 0.28) },
      },
    }),
  ]);
  assert.deepEqual(compiled.resolved.light, {
    "--fallback": "#123456",
    "--hsl-green": "#008000",
    "--lab-red": "#ff0000",
    "--oklch-gray": "#636363",
    "--oklch-red": "#ff0000",
    "--p3-red": "#ff0000",
    "--veil": "rgba(11, 17, 20, 0.28)",
    "--violet": "#8e51ff",
  });
  assert.equal(
    blockOf(compiled.css, ":root, :host").get("--violet"),
    "oklch(0.606 0.25 292.717)",
  );
});

await test("every CSS Color 4 space converts to its sRGB text, including HWB grey and missing components; a conversion that breaks a space or transfer function fails it", () => {
  const compiled = compileDesign([
    tokensDesign({
      base: {
        "c-srgb": color("srgb", [0.4, 0.3, 0.6]),
        "c-srgb-linear": color("srgb-linear", [0.13, 0.07, 0.32]),
        "c-hsl": color("hsl", [260, 33, 48]),
        "c-hwb": color("hwb", [260, 30, 40]),
        "c-hwb-gray": color("hwb", [260, 60, 60]),
        "c-p3": color("display-p3", [0.4, 0.3, 0.6]),
        "c-a98": color("a98-rgb", [0.4, 0.3, 0.6]),
        "c-prophoto": color("prophoto-rgb", [0.35, 0.25, 0.5]),
        "c-rec2020": color("rec2020", [0.35, 0.25, 0.55]),
        "c-xyz65": color("xyz-d65", [0.1, 0.09, 0.3]),
        "c-xyz50": color("xyz-d50", [0.1, 0.09, 0.22]),
        "c-lab": color("lab", [40, 25, -40]),
        "c-lch": color("lch", [40, 47, 302]),
        "c-oklab": color("oklab", [0.5, 0.05, -0.1]),
        "c-oklch": color("oklch", [0.5, 0.11, 296]),
        "c-none": color("lab", [50, "none", -20], { alpha: 0.5 }),
      },
    }),
  ]);
  assert.deepEqual(compiled.resolved.light, {
    "--c-a98": "#6f4b9d",
    "--c-hsl": "#6d52a3",
    "--c-hwb": "#664d99",
    "--c-hwb-gray": "#808080",
    "--c-lab": "#6b51a0",
    "--c-lch": "#6b51a0",
    "--c-none": "rgba(104, 120, 153, 0.5)",
    "--c-oklab": "#6a549b",
    "--c-oklch": "#69549a",
    "--c-p3": "#6b4b9e",
    "--c-prophoto": "#6f4999",
    "--c-rec2020": "#6f4a9d",
    "--c-srgb": "#664d99",
    "--c-srgb-linear": "#654b99",
    "--c-xyz50": "#455194",
    "--c-xyz65": "#355296",
  });
});

await test("resolved values hold each role's palette steps as Nuxt UI names them, the neutral role read from old-neutral as Nuxt UI reads it; a compiler that leaves the role steps to the browser, or reads neutral from --color-neutral, fails it", () => {
  const { resolved } = compileDesign([
    tokensDesign({
      theme: { roles: { primary: "terracotta", neutral: "neutral" } },
      base: {
        color: {
          terracotta: palette((step) => (step === 400 ? "#e07a4f" : "#2a1006")),
          neutral: palette(() => "#5b6671"),
          "old-neutral": palette(() => "#737373"),
        },
      },
    }),
  ]);
  assert.equal(resolved.light["--ui-color-primary-400"], "#e07a4f");
  assert.equal(resolved.dark["--ui-color-primary-400"], "#e07a4f");
  assert.equal(resolved.light["--ui-color-primary-500"], "#2a1006");
  assert.equal(resolved.light["--ui-color-neutral-500"], "#737373");
});

await test("the DMS formulas reduce to the values the dashboard computes: the accent fill and its ink follow the project's primary in light and in dark; a compiler that resolves only tokens fails it", () => {
  const dms = dmsDefaultDesign();
  const byDefault = compileDesign(dms.sources, dms).resolved;
  assert.equal(byDefault.light["--dms-accent-fill"], "#4dd9e6");
  assert.equal(byDefault.light["--dms-accent-on-fill"], "#03171b");
  assert.equal(byDefault.light["--ui-primary"], "#136470");
  assert.equal(byDefault.dark["--ui-primary"], "#4dd9e6");
  const branded = compileDesign([...dms.sources, terracotta()], dms).resolved;
  assert.equal(branded.light["--dms-accent-fill"], "#e07a4f");
  assert.equal(branded.dark["--dms-accent-fill"], "#e07a4f");
  assert.equal(branded.light["--dms-accent-on-fill"], "#150803");
});

await test("a token of a formula's variable replaces the formula in the resolved values, and a formula that reads a variable no source declares has no value; a compiler that evaluates the formula over the token, or writes the unresolved var(), fails it", () => {
  const dms = dmsDefaultDesign();
  const pinned = tokensDesign({
    base: {
      dms: { "accent-fill": { $type: "color", $value: srgb("#336699") } },
    },
  });
  const orphan = {
    ...dms,
    formulas: {
      ...dms.formulas,
      light: { ...dms.formulas.light, "--dms-orphan": "var(--dms-nowhere)" },
    },
  };
  const { light } = compileDesign([...dms.sources, pinned], orphan).resolved;
  assert.equal(light["--dms-accent-fill"], "#336699");
  assert.equal(light["--dms-accent-on-fill"], light["--ui-color-primary-50"]);
  assert.equal(light["--dms-orphan"], undefined);
  assert.ok(Object.values(light).every((value) => !value.includes("var(")));
});

await test("color-mix in srgb follows CSS Color 5: one percentage completes the other, two that sum under 100 scale the alpha, and transparent mixes premultiplied; a compiler that averages the channels of transparent fails it", () => {
  assert.deepEqual(
    mixed(
      {
        "--tint": "color-mix(in srgb, #ff0000 9%, transparent)",
        "--half": "color-mix(in srgb, #ff0000 30%, #0000ff 30%)",
        "--warm": "color-mix(in srgb, #f59e0b 80%, white)",
        "--leading": "color-mix(in srgb, 25% black, white)",
        "--nested":
          "color-mix(in srgb, color-mix(in srgb, var(--ink) 50%, black) 25%, white)",
        "--ring": "0 0 0 4px color-mix(in srgb, var(--ink) 55%, transparent)",
        "--other-space": "color-mix(in oklch, #ff0000 50%, white)",
      },
      { ink: { $type: "color", $value: srgb("#204060") } },
    ),
    {
      "--half": "rgba(128, 0, 128, 0.6)",
      "--ink": "#204060",
      "--leading": "#bfbfbf",
      "--nested": "#c3c7cb",
      "--ring": "0 0 0 4px rgba(32, 64, 96, 0.55)",
      "--tint": "rgba(255, 0, 0, 0.09)",
      "--warm": "#f7b13c",
    },
  );
});

await test("a var() fallback stands in for a variable no source declares and gives way to one that is declared, and a formula that is the keyword transparent, black or white resolves as sRGB text, as every resolved color is; a compiler that leaves var(--spacing, 0.25rem) unresolved, lets the fallback win over a declared variable, or writes the bare keyword for an e-mail client fails it", () => {
  assert.deepEqual(
    mixed(
      {
        "--unit": "calc(var(--spacing, 0.25rem) * 2)",
        "--known": "calc(var(--gap, 1px) * 2)",
        "--clear": "transparent",
        "--ink": "Black",
        "--paper": "white",
        "--no-fallback": "calc(var(--nowhere) * 2)",
      },
      { gap: { $type: "dimension", $value: { value: 4, unit: "px" } } },
    ),
    {
      "--clear": "rgba(0, 0, 0, 0)",
      "--gap": "4px",
      "--ink": "#000000",
      "--known": "calc(4px * 2)",
      "--paper": "#ffffff",
      "--unit": "calc(0.25rem * 2)",
    },
  );
});

await test("a fallback nested in another resolves, and a variable that is declared but has no value leaves the formula that reads it without one, as the browser keeps the declared value; a compiler that resolves one level of var() only, or lets the fallback stand in for a declared variable, fails it", () => {
  assert.deepEqual(
    mixed({
      "--nested": "calc(var(--nowhere, var(--nothing, 3px)) * 2)",
      "--hidden": "var(--nowhere)",
      "--reads-hidden": "calc(var(--hidden, 9px) * 2)",
    }),
    { "--nested": "calc(3px * 2)" },
  );
});

await test("formulas that read each other resolve in any order, and a cycle has no value; a compiler that recurses forever or depends on the declaration order fails it", () => {
  assert.deepEqual(
    mixed(
      {
        "--outer": "var(--inner)",
        "--inner": "var(--ink)",
        "--loop-a": "var(--loop-b)",
        "--loop-b": "var(--loop-a)",
      },
      { ink: { $type: "color", $value: srgb("#204060") } },
    ),
    { "--ink": "#204060", "--inner": "#204060", "--outer": "#204060" },
  );
});

await test("a font family whose name reads as a var() leaves the formula that reads it without a value, and the compile ends; a compiler that evaluates the name again and again fails it", () => {
  const { status, stdout } = spawnSync(
    process.execPath,
    [
      "--max-old-space-size=256",
      "--input-type=module",
      "--eval",
      `import { compileDesign } from ${JSON.stringify(import.meta.resolve("../dist/index.js"))};
      import { tokensDesign } from ${JSON.stringify(import.meta.resolve("./helpers/designs.mjs"))};
      const sans = { $type: "fontFamily", $value: ["var(--font-sans)"] };
      const formulas = { light: { "--text": "var(--font-sans)", "--unit": "1px" } };
      const compiled = compileDesign([tokensDesign({ base: { font: { sans } } })], { formulas });
      console.log(JSON.stringify(compiled.resolved.light));`,
    ],
    { encoding: "utf8", timeout: 20_000 },
  );
  assert.equal(status, 0);
  assert.deepEqual(JSON.parse(stdout), {
    "--font-sans": '"var(--font-sans)"',
    "--unit": "1px",
  });
});
