import assert from "node:assert/strict";
import test from "node:test";
import {
  canvasColours,
  canvasTexts,
  compileDesign,
  dmsDefaultDesign,
  floatingSurfaceColours,
  floatingSurfaceTexts,
  surfaceColours,
  surfaceTextsOverCanvas,
} from "../dist/index.js";
import { wcagContrast } from "./helpers/contrast.mjs";
import { srgb, tokensDesign } from "./helpers/designs.mjs";

/**
 * @param {string} hex
 * @param {number} [alpha]
 */
const colour = (hex, alpha = 1) => ({
  rgb: [1, 3, 5].map(
    (index) => parseInt(hex.slice(index, index + 2), 16) / 255,
  ),
  alpha,
});

/**
 * @param {readonly { rgb: readonly number[], alpha: number }[] | undefined} colours
 */
const hexes = (colours) =>
  colours?.map(
    ({ rgb }) =>
      `#${rgb
        .map((channel) =>
          Math.round(channel * 255)
            .toString(16)
            .padStart(2, "0"),
        )
        .join("")}`,
  );

const TWO_LAYERS =
  "linear-gradient(to bottom, rgba(255, 0, 0, 0.5) 0%, rgba(255, 0, 0, 0) 100%), linear-gradient(to bottom, #0000ff 0%, rgba(0, 0, 255, 0) 100%)";

await test("the canvas shows its colour, and each combination of one colour or none per layer, a stop or one between two stops, composited in paint order, the last layer under the first; a reader that composites the first layer at the bottom, or leaves a combination out, fails it", () => {
  const shown = canvasColours(colour("#000000"), TWO_LAYERS);
  assert.equal(shown?.length, 100);
  for (const stopsOnly of ["#000000", "#0000ff", "#800000", "#800080"]) {
    assert.ok(hexes(shown)?.includes(stopsOnly), stopsOnly);
  }
  assert.ok(hexes(shown)?.includes("#000080"), "half of the blue fade");
  assert.deepEqual(hexes(canvasColours(colour("#123456"), "none")), [
    "#123456",
  ]);
  assert.equal(canvasColours(colour("#000000"), "var(--x)"), undefined);
  assert.equal(
    canvasColours(colour("#000000"), "linear-gradient(to bottom, nope 0%)"),
    undefined,
  );
});

await test("a surface shows itself when it is opaque and else the surface over each colour of the canvas; a reader that composites an opaque surface, or leaves a translucent one on its own, fails it", () => {
  const canvas = [colour("#000000"), colour("#ffffff")];
  assert.deepEqual(hexes(surfaceColours(colour("#112233"), canvas)), [
    "#112233",
  ]);
  assert.deepEqual(hexes(surfaceColours(colour("#ffffff", 0.5), canvas)), [
    "#808080",
    "#ffffff",
  ]);
});

await test("a canvas colour between two stops that no stop shows is measured: black reads at 5.25 on the red stop and 15.3 on the lime one, and under 4.5 a little way between; a canvas that lists the stops only reports every colour as readable", () => {
  const shown = hexes(
    canvasColours(
      colour("#ffffff"),
      "linear-gradient(to bottom, #ff0000 0%, #00ff00 100%)",
    ),
  );
  const worst = (/** @type {readonly string[] | undefined} */ colours) =>
    Math.min(...(colours ?? []).map((on) => wcagContrast("#000000", on)));
  assert.ok(worst(shown?.slice(0, 3)) >= 4.5);
  assert.ok(worst(shown) < 4.5);
});

const VALUES = {
  "--ui-bg-muted": "#10151a",
  "--dms-canvas-layer":
    "linear-gradient(to bottom, #ffffff 0%, rgba(255, 255, 255, 0) 70%)",
  "--dms-surface-card": "rgba(16, 21, 26, 0.6)",
  "--dms-surface-sidebar": "var(--dms-surface-card)",
  "--dms-surface-opaque": "#112233",
};

await test("the resolved values give the canvas and a surface over it as #rrggbb, a plain alias followed, an opaque surface as itself and nothing for a value that cannot be read; a reader of --ui-bg only, or of the surface without the canvas, fails it", () => {
  assert.deepEqual(canvasTexts(VALUES), [
    "#10151a",
    "#ffffff",
    "#10151a",
    "#e1e2e2",
    "#c3c5c6",
    "#a5a7a9",
    "#888a8d",
    "#6a6d70",
    "#4c5053",
    "#2e3237",
  ]);
  assert.deepEqual(surfaceTextsOverCanvas(VALUES, "--dms-surface-card"), [
    "#10151a",
    "#707376",
    "#10151a",
    "#64676a",
    "#585b5f",
    "#4c5053",
    "#404448",
    "#34383c",
    "#282c31",
    "#1c2125",
  ]);
  assert.deepEqual(
    surfaceTextsOverCanvas(VALUES, "--dms-surface-sidebar"),
    surfaceTextsOverCanvas(VALUES, "--dms-surface-card"),
  );
  const { "--dms-canvas-layer": _layer, ...withoutLayer } = VALUES;
  assert.deepEqual(
    surfaceTextsOverCanvas(withoutLayer, "--dms-surface-opaque"),
    ["#112233"],
  );
  for (const values of [
    withoutLayer,
    { ...VALUES, "--dms-canvas-layer": "linear-gradient(to bottom, nope 0%)" },
    { ...VALUES, "--ui-bg-muted": "rgba(16, 21, 26, 0.5)" },
    { ...VALUES, "--ui-bg-muted": "var(--missing)" },
  ]) {
    assert.equal(
      surfaceTextsOverCanvas(values, "--dms-surface-card"),
      undefined,
    );
    assert.equal(canvasTexts(values), undefined);
  }
  assert.equal(
    surfaceTextsOverCanvas(VALUES, "--dms-surface-missing"),
    undefined,
  );
});

await test("a surface that floats over any content shows itself when opaque, else its composite over black and over white, and a text between those two in luminance also meets the composite that matches it; a reader that keeps the two ends only, or measures the surface on its own colour, fails it", () => {
  const half = colour("#ffffff", 0.5);
  assert.deepEqual(
    hexes(floatingSurfaceColours(colour("#112233"), colour("#ffffff"))),
    ["#112233"],
  );
  assert.deepEqual(hexes(floatingSurfaceColours(half, colour("#000000"))), [
    "#808080",
    "#ffffff",
  ]);
  const middle = floatingSurfaceColours(half, colour("#bbbbbb"));
  assert.equal(middle.length, 3);
  assert.deepEqual(hexes(middle.slice(0, 1).concat(middle.slice(2))), [
    "#808080",
    "#ffffff",
  ]);
  assert.ok(
    wcagContrast("#bbbbbb", hexes(middle.slice(1, 2))[0] ?? "") < 1.01,
    "the backdrop that matches the text reads at 1:1 behind it",
  );
  const tinted = floatingSurfaceColours(
    colour("#203a6a", 0.9),
    colour("#384058"),
  );
  assert.equal(tinted.length, 3);
  assert.ok(
    wcagContrast("#384058", hexes(tinted.slice(1, 2))[0] ?? "") < 1.01,
    "a tinted surface matches too",
  );
});

const FLOATING = {
  "--dms-surface-popover": "rgba(16, 21, 26, 0.9)",
  "--dms-surface-alias": "var(--dms-surface-popover)",
  "--dms-surface-opaque": "#112233",
  "--ui-text-dimmed": "#20262c",
  "--ui-text-highlighted": "#ffffff",
};

await test("the resolved values give a floating surface behind a text as #rrggbb, an alias followed and an opaque surface as itself, and nothing when either cannot be read; a reader that ignores the text, or one that needs the canvas, fails it", () => {
  const popover = floatingSurfaceTexts(
    FLOATING,
    "--dms-surface-popover",
    "--ui-text-dimmed",
  );
  assert.equal(popover?.length, 3);
  assert.deepEqual(
    floatingSurfaceTexts(FLOATING, "--dms-surface-alias", "--ui-text-dimmed"),
    popover,
  );
  assert.equal(
    floatingSurfaceTexts(
      FLOATING,
      "--dms-surface-popover",
      "--ui-text-highlighted",
    )?.length,
    2,
  );
  assert.deepEqual(
    floatingSurfaceTexts(FLOATING, "--dms-surface-opaque", "--ui-text-dimmed"),
    ["#112233"],
  );
  for (const [surface, text] of [
    ["--dms-surface-missing", "--ui-text-dimmed"],
    ["--dms-surface-popover", "--ui-text-missing"],
  ]) {
    assert.equal(
      floatingSurfaceTexts(FLOATING, surface ?? "", text ?? ""),
      undefined,
    );
  }
});

/**
 * @param {string} text
 */
const channels = (text) => {
  const numbers = text.match(/[\d.]+/gu) ?? [];
  if (text.startsWith("#")) {
    return [1, 3, 5]
      .map((at) => parseInt(text.slice(at, at + 2), 16))
      .concat(1);
  }
  return numbers.map(Number);
};

/**
 * @param {number[]} top
 * @param {number[]} bottom
 */
const over = (top, bottom) => {
  const alpha = top[3] ?? 1;
  const under = bottom[3] ?? 1;
  const total = alpha + under * (1 - alpha);
  return [0, 1, 2]
    .map(
      (at) =>
        ((top[at] ?? 0) * alpha + (bottom[at] ?? 0) * under * (1 - alpha)) /
        total,
    )
    .concat(total);
};

/** @param {number[]} colour */
const hex = (colour) =>
  `#${colour
    .slice(0, 3)
    .map((channel) => Math.round(channel).toString(16).padStart(2, "0"))
    .join("")}`;

const dms = dmsDefaultDesign();

/**
 * @param {string} translucency
 */
const compiledWith = (translucency) =>
  compileDesign(
    [
      ...dms.sources,
      tokensDesign({
        theme: {
          components: {
            surface: { "*": { translucency } },
            canvas: { "*": { backdrop: "aurora" } },
          },
        },
        base: {
          dms: {
            "accent-fill": { $type: "color", $value: srgb("#ffffff", 0.3) },
            canvas: {
              "gradient-1": {
                $type: "gradient",
                $value: [
                  { color: srgb("#ffffff"), position: 0 },
                  { color: srgb("#ffffff", 0), position: 0.7 },
                ],
              },
              "gradient-2": {
                $type: "gradient",
                $value: [
                  { color: srgb("#f59e0b", 0.5), position: 0 },
                  { color: srgb("#f59e0b", 0), position: 0.7 },
                ],
              },
            },
          },
        },
      }),
    ],
    dms,
  );

/**
 * @param {Readonly<Record<string, string>>} values
 */
const shownFills = (values) => {
  const ground = channels(values["--ui-bg-muted"] ?? "");
  const white = [255, 255, 255, 1];
  const amber = [245, 158, 11];
  const canvas = [undefined, white, [...amber, 0.5], [...amber, 0]].flatMap(
    (second) =>
      [undefined, white, [255, 255, 255, 0]].map((first) => {
        const lower = second === undefined ? ground : over(second, ground);
        return first === undefined ? lower : over(first, lower);
      }),
  );
  const card = channels(values["--dms-surface-card"] ?? "");
  const fill = channels(values["--dms-accent-fill"] ?? "");
  return canvas.map((under) => over(fill, over(card, under)));
};

/**
 * @param {string} ink
 * @param {number[][]} fills
 */
const worst = (ink, fills) =>
  Math.min(...fills.map((fill) => wcagContrast(ink, hex(fill))));

await test("a translucent fill is read on the card surface over every colour the canvas shows, so its ink is the one that reads best across them: under a glass card on an aurora with a white stop, a white fill at 30 percent takes black, and under an opaque card the pale ink; a compiler that composites the fill over the page only, or over the card without the canvas, fails it", () => {
  const glass = compiledWith("glass").resolved.dark;
  const opaque = compiledWith("opaque").resolved.dark;
  const fills = shownFills(glass);
  const chosen = glass["--dms-accent-on-fill"] ?? "";
  const opaqueInk = opaque["--dms-accent-on-fill"] ?? "";

  assert.equal(chosen, "#000000");
  assert.equal(opaqueInk, "#e6fbfc");
  for (const other of ["#ffffff", opaqueInk]) {
    assert.ok(
      worst(chosen, fills) > worst(other, fills),
      `${other} reads at ${worst(other, fills)} where ${chosen} reads at ${worst(chosen, fills)}`,
    );
  }
  assert.ok(
    worst(opaqueInk, shownFills(opaque).slice(0, 1)) >= 4.5,
    "the pale ink reads on the fill over the opaque card",
  );
});

await test("a gradient stop of 80,000 digits that ends in no unit is refused in under a second, and stops at 12%, 12.%, 1.5% and .5% are read; a pattern that splits the digits every way takes about 7 and fails it", () => {
  const shows = (/** @type {string} */ stop) =>
    canvasColours(
      colour("#000000"),
      `linear-gradient(#ff0000 ${stop}, #0000ff)`,
    );
  const start = performance.now();
  assert.equal(
    canvasColours(
      colour("#000000"),
      `linear-gradient(${"1".repeat(80_000)}!, #0000ff)`,
    ),
    undefined,
  );
  const elapsed = performance.now() - start;
  assert.ok(elapsed < 1_000, `${elapsed} ms`);
  for (const stop of ["12%", "12.%", "1.5%", ".5%"]) {
    assert.equal(shows(stop)?.length, shows("50%")?.length, stop);
    assert.ok(hexes(shows(stop))?.includes("#ff0000"), stop);
  }
});
