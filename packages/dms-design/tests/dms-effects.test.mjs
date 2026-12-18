import assert from "node:assert/strict";
import test from "node:test";
import { compileDesign, dmsDefaultDesign } from "../dist/index.js";
import { blockOf, tokensDesign } from "./helpers/designs.mjs";

const dms = dmsDefaultDesign();
const compiled = compileDesign(dms.sources, dms);
const base = blockOf(compiled.css, ":root, :host");
const light = blockOf(compiled.css, ":root");
const dark = blockOf(compiled.css, ".dark");

const BLURS = {
  "--dms-blur-veil": "4px",
  "--dms-blur-chrome": "8px",
  "--dms-blur-badge": "12px",
};
const IMAGES = Object.keys(dms.formulas.light ?? {}).filter((variable) =>
  variable.endsWith("-image"),
);

await test("the DMS default declares the three backdrop blurs as the lengths of Tailwind's xs, sm and md steps in the base block; a default that reads a Tailwind step variable the stylesheet may not emit, or moves a blur into a mode, fails it", () => {
  for (const [variable, value] of Object.entries(BLURS)) {
    assert.equal(base.get(variable), value, variable);
    assert.equal(light.has(variable), false, `${variable} in light`);
  }
});

await test("each image is declared in the light and the dark blocks, not in the base block, and each reduces to a value with no var() left in both modes, so a .dark set on a part of the page repaints it from that part's colours; an image in the base block only keeps the light colours inside a dark part", () => {
  assert.ok(IMAGES.length >= 20, `${IMAGES.length} images`);
  for (const variable of IMAGES) {
    assert.equal(base.has(variable), false, `${variable} in base`);
    assert.ok(light.has(variable), `${variable} in light`);
    assert.ok(dark.has(variable), `${variable} in dark`);
    for (const mode of /** @type {const} */ (["light", "dark"])) {
      const resolved = compiled.resolved[mode][variable] ?? "";
      if (variable === "--dms-stage-glow-image" && mode === "light") {
        assert.equal(resolved, "none", `${variable} ${mode}`);
        continue;
      }
      assert.match(resolved, /gradient\(/u, `${variable} ${mode}`);
      assert.doesNotMatch(resolved, /var\(/u, `${variable} ${mode}`);
    }
  }
});

await test("the wash of a tone interpolates in oklab between its tint at 0% and at 100%, over its tint variable, as Tailwind's bg-linear-to-b with a from and a to stop wrote it; a wash that drops the interpolation space or the stops, or reads a colour of its own, fails it", () => {
  assert.equal(
    light.get("--dms-wash-primary-image"),
    "linear-gradient(to bottom in oklab, var(--dms-accent-tint) 0%, var(--dms-accent-tint) 100%)",
  );
  assert.equal(
    dark.get("--dms-wash-warning-image"),
    "linear-gradient(to bottom in oklab, var(--dms-warning-tint) 0%, var(--dms-warning-tint) 100%)",
  );
});

await test("the loading sweep reads the assistant's palette at the step Nuxt UI's --ui-assistant reads in each mode, 500 in light and 400 in dark, and follows the role the assistant input role points at; a sweep that reads the same step in both modes, or a role of its own, fails it", () => {
  assert.match(
    light.get("--dms-loading-sweep-image") ?? "",
    /var\(--ui-color-secondary-500\)/u,
  );
  assert.match(
    dark.get("--dms-loading-sweep-image") ?? "",
    /var\(--ui-color-secondary-400\)/u,
  );
  const project = tokensDesign({
    theme: { inputRoles: { assistant: "success" } },
  });
  const css = compileDesign([...dms.sources, project], dms).css;
  assert.match(
    blockOf(css, ":root").get("--dms-loading-sweep-image") ?? "",
    /var\(--ui-color-success-500\)/u,
  );
  assert.match(
    blockOf(css, ".dark").get("--dms-loading-sweep-image") ?? "",
    /var\(--ui-color-success-400\)/u,
  );
});

await test("the scrim of a photo fades the media overlay, black in light and in dark since a picture is, from 75% at the foot to transparent at the top, interpolated in oklab as Tailwind's from-black/75 to-transparent wrote it; a scrim that reads the page colour, fades toward the foot, or differs between the modes, fails it", () => {
  assert.equal(
    light.get("--dms-media-scrim-image"),
    "linear-gradient(to top in oklab, color-mix(in oklab, var(--color-media-overlay) 75%, transparent) 0%, transparent 100%)",
  );
  assert.equal(
    dark.get("--dms-media-scrim-image"),
    light.get("--dms-media-scrim-image"),
  );
  for (const mode of /** @type {const} */ (["light", "dark"])) {
    assert.equal(
      compiled.resolved[mode]["--dms-media-scrim-image"],
      "linear-gradient(to top in oklab, rgba(0, 0, 0, 0.75) 0%, transparent 100%)",
      mode,
    );
  }
});

await test("a token named after a blur or an image replaces its formula, so a design system pins the glass and the gradient it wants; a compile that keeps the formula beside the token fails it", () => {
  const project = tokensDesign({
    base: {
      dms: {
        "blur-veil": { $type: "dimension", $value: { value: 16, unit: "px" } },
      },
    },
  });
  const pinned = compileDesign([...dms.sources, project], dms);
  assert.equal(
    blockOf(pinned.css, ":root, :host").get("--dms-blur-veil"),
    "16px",
  );
  assert.equal(
    blockOf(pinned.css, ":root, :host").get("--dms-blur-chrome"),
    "8px",
  );
});

await test("an oklab mix with transparent reduces to the colour at its strength, as it does in srgb, while an oklab mix of two colours stays unresolved; an evaluator that reads every oklab mix as srgb gives the second a wrong colour, and one that refuses every oklab mix leaves the washes unresolved", () => {
  const layer = {
    formulas: {
      light: {
        "--test-wash": "color-mix(in oklab, #ff0000 10%, transparent)",
        "--test-between": "color-mix(in oklab, #ff0000 50%, #0000ff)",
      },
    },
  };
  const resolved = compileDesign(dms.sources, layer).resolved.light;
  assert.equal(resolved["--test-wash"], "rgba(255, 0, 0, 0.1)");
  assert.equal(resolved["--test-between"], undefined);
});
