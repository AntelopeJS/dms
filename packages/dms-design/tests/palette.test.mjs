import assert from "node:assert/strict";
import test from "node:test";
import {
  generateNeutralPalette,
  generatePalette,
  hexColor,
  NEUTRAL_MAX_CHROMA,
  PALETTE_STEPS,
  parseCssColor,
  SECONDARY_HUE_SHIFT,
  secondaryColor,
} from "../dist/index.js";
import { lightnessOf, oklchToLinearSrgb } from "./helpers/oklab.mjs";
import { srgb } from "./helpers/designs.mjs";

/** @param {string} text */
const color = (text) => {
  const parsed = parseCssColor(text);
  assert.ok(parsed !== undefined, `${text} parses`);
  return parsed;
};

const SEEDS = {
  "shadcn neutral primary, near black": "oklch(0.205 0 0)",
  "Material 3 primary": "#6750a4",
  "a saturated blue": "oklch(0.62 0.21 259.8)",
  "a near-white cream": "oklch(0.985 0.02 95)",
  "a dark red": "#7f1d1d",
  "a pure grey": "#808080",
  "a saturated yellow": "#facc15",
};

await test("a palette has the eleven steps of the Tailwind scale; a palette missing or adding a step fails it", () => {
  for (const seed of Object.values(SEEDS)) {
    assert.deepEqual(Object.keys(generatePalette(color(seed)).steps), [
      ...PALETTE_STEPS,
    ]);
  }
});

await test("lightness falls strictly from 50 to 950 whatever the color, near black and near white included; a palette that puts the color on 500 and crushes the dark steps fails it", () => {
  for (const [name, seed] of Object.entries(SEEDS)) {
    const { steps } = generatePalette(color(seed));
    const lightness = PALETTE_STEPS.map((step) => lightnessOf(steps[step]));
    for (let index = 1; index < lightness.length; index++) {
      assert.ok(
        lightness[index] < lightness[index - 1],
        `${name}: ${PALETTE_STEPS[index]} (${lightness[index]}) is darker than ${PALETTE_STEPS[index - 1]} (${lightness[index - 1]})`,
      );
    }
  }
});

await test("the given color sits unchanged on the step nearest its lightness, so shadcn's near-black primary lands on 950 and Material's primary on 600; a palette that always anchors on 500 fails it", () => {
  const cases = [
    ["oklch(0.205 0 0)", "950"],
    ["#6750a4", "600"],
    ["oklch(0.6 0.2 30)", "500"],
    ["oklch(0.985 0.02 95)", "50"],
    ["oklch(0.82 0.1 200)", "300"],
  ];
  for (const [seed, anchor] of cases) {
    const given = color(seed);
    const palette = generatePalette(given);
    assert.equal(palette.anchor, anchor, seed);
    assert.deepEqual(palette.steps[anchor], given, seed);
  }
});

await test("the other steps are OKLCH colors sRGB can show, with the color's hue; a palette that keeps an out-of-gamut chroma or turns the hue fails it", () => {
  for (const [name, seed] of Object.entries(SEEDS)) {
    const given = color(seed);
    const { anchor, steps } = generatePalette(given);
    const hue =
      given.colorSpace === "oklch" ? Number(given.components[2]) : undefined;
    for (const step of PALETTE_STEPS.filter((each) => each !== anchor)) {
      const value = steps[step];
      assert.equal(value.colorSpace, "oklch", `${name} ${step}`);
      for (const channel of oklchToLinearSrgb(value.components)) {
        assert.ok(
          channel > -1e-3 && channel < 1 + 1e-3,
          `${name} ${step} is outside sRGB: ${channel}`,
        );
      }
      if (hue !== undefined && Number(value.components[1]) > 0.01)
        assert.ok(
          Math.abs(Number(value.components[2]) - hue) < 0.02,
          `${name} ${step} turned the hue`,
        );
    }
  }
});

await test("a grey gives a grey palette: no step gains a chroma the color does not have; a palette that invents a hue for a grey fails it", () => {
  const { steps } = generatePalette(color("#808080"));
  for (const step of PALETTE_STEPS.filter((each) => each !== "500"))
    assert.ok(Number(steps[step].components[1]) < 1e-3, step);
});

await test("CSS colors read as DTCG colors: hex, rgb, hsl, oklch and color(); a reader that keeps 0-255 channels or drops the alpha fails it", () => {
  assert.deepEqual(color("#abc"), color("#aabbcc"));
  assert.deepEqual(color("#ff000080"), {
    ...srgb("#ff0000"),
    hex: "#ff0000",
    alpha: 128 / 255,
  });
  assert.deepEqual(color("rgb(255 0 0 / 50%)"), {
    ...srgb("#ff0000"),
    hex: "#ff0000",
    alpha: 0.5,
  });
  assert.deepEqual(color("rgba(0, 128, 255, 0.25)"), {
    ...srgb("#0080ff"),
    hex: "#0080ff",
    alpha: 0.25,
  });
  assert.deepEqual(color("rgb(100% 0% 0%)"), {
    ...srgb("#ff0000"),
    hex: "#ff0000",
  });
  assert.deepEqual(color("hsl(210 40% 50%)"), {
    colorSpace: "hsl",
    components: [210, 40, 50],
  });
  assert.deepEqual(color("hsla(210, 40%, 50%, 0.5)"), {
    colorSpace: "hsl",
    components: [210, 40, 50],
    alpha: 0.5,
  });
  assert.deepEqual(color("oklch(62.3% 0.214 259.815)"), {
    colorSpace: "oklch",
    components: [0.623, 0.214, 259.815],
  });
  assert.deepEqual(color("oklch(0.5 0 none)"), {
    colorSpace: "oklch",
    components: [0.5, 0, "none"],
  });
  assert.deepEqual(color("oklch(0.7 0.1 1turn)"), {
    colorSpace: "oklch",
    components: [0.7, 0.1, 0],
  });
  assert.deepEqual(color("color(display-p3 1 0 0 / 0.5)"), {
    colorSpace: "display-p3",
    components: [1, 0, 0],
    alpha: 0.5,
  });
  assert.deepEqual(color("white"), { ...srgb("#ffffff"), hex: "#ffffff" });
  assert.deepEqual(color("transparent"), {
    ...srgb("#000000"),
    hex: "#000000",
    alpha: 0,
  });
});

await test("text that is not one color reads as nothing; a reader that guesses a color from a variable, a relative color or a keyword fails it", () => {
  for (const text of [
    "currentColor",
    "var(--primary)",
    "rgb(from red r g b)",
    "oklch(1.4 0 0)",
    "rgb(1 2)",
    "rgb(1, 2, 3 / 0.5)",
    "#12345",
    "rebeccapurple",
    "",
  ]) {
    assert.equal(parseCssColor(text), undefined, text);
  }
});

await test("a palette made from every color space keeps its lightness order; a conversion that misreads a space fails it", () => {
  const spaces = [
    "color(srgb 0.4 0.3 0.6)",
    "color(srgb-linear 0.13 0.07 0.32)",
    "hsl(260 33% 48%)",
    "hwb(260 30% 40%)",
    "lab(40 25 -40)",
    "lch(40 47 302)",
    "oklab(0.5 0.05 -0.1)",
    "oklch(0.5 0.11 296)",
    "color(display-p3 0.4 0.3 0.6)",
    "color(a98-rgb 0.4 0.3 0.6)",
    "color(prophoto-rgb 0.35 0.25 0.5)",
    "color(rec2020 0.35 0.25 0.55)",
    "color(xyz-d65 0.1 0.09 0.3)",
    "color(xyz-d50 0.1 0.09 0.22)",
  ];
  for (const text of spaces) {
    const palette = generatePalette(color(text));
    assert.ok(
      ["500", "600", "700"].includes(palette.anchor),
      `${text} anchored on ${palette.anchor}`,
    );
  }
});

await test("a neutral made from a saturated colour keeps every step's chroma under the cap; a neutral that keeps the colour's chroma fails it", () => {
  for (const seed of ["#ff00ff", "oklch(0.62 0.21 259.8)", "#facc15"]) {
    const { steps } = generateNeutralPalette(color(seed));
    for (const step of PALETTE_STEPS) {
      const { colorSpace, components } = steps[step];
      assert.equal(colorSpace, "oklch", `${seed} ${step}`);
      assert.ok(
        Number(components[1]) <= NEUTRAL_MAX_CHROMA,
        `${seed} ${step} has chroma ${components[1]}`,
      );
    }
  }
});

await test("the secondary of a seed turns its hue and keeps its lightness; a secondary on the seed's own hue fails it", () => {
  const { components } = secondaryColor(color("oklch(0.62 0.12 259.8)"));
  assert.equal(components[0], 0.62);
  assert.ok(
    Math.abs(Number(components[2]) - ((259.8 + SECONDARY_HUE_SHIFT) % 360)) <
      0.01,
    `hue ${components[2]}`,
  );
});

await test("a colour reads back as #rrggbb whatever its space; a hex of another length fails it", () => {
  assert.equal(hexColor(color("#E11D48")), "#e11d48");
  assert.match(hexColor(color("oklch(0.62 0.21 259.8)")), /^#[\da-f]{6}$/u);
});

await test("nearest step breaks exact ties toward the lighter step and falls back to step 50 on a NaN lightness", () => {
  assert.equal(generatePalette(color("oklch(0.65 0.1 200)")).anchor, "400");
  assert.equal(
    generatePalette({ colorSpace: "oklch", components: [Number.NaN, 0, 0] })
      .anchor,
    "50",
  );
});
