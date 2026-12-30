import assert from "node:assert/strict";
import test from "node:test";
import {
  compositeOver,
  fillSurfaces,
  fillSurfaceTexts,
  imageStopColours,
} from "../dist/index.js";
import { wcagContrast } from "./helpers/contrast.mjs";
import { srgb } from "./helpers/designs.mjs";
import { srgbToOklab } from "./helpers/oklab.mjs";

/** @param {string} hex */
const opaque = (hex) => ({
  rgb: [1, 3, 5].map(
    (index) => parseInt(hex.slice(index, index + 2), 16) / 255,
  ),
  alpha: 1,
});

/**
 * @param {readonly (readonly { rgb: readonly number[], alpha: number }[])[] | undefined} layers
 */
const bytes = (layers) =>
  layers?.map((layer) =>
    layer.map(
      ({ rgb, alpha }) =>
        `${rgb.map((channel) => Math.round(channel * 255)).join(",")}/${alpha}`,
    ),
  );

await test("none is no layer and a gradient layer lists its stop colours, with its direction and size arguments skipped, and every position, hint and second position ignored; a reader that counts the direction as a stop, or reads a position as a colour, fails it", () => {
  assert.deepEqual(imageStopColours("none"), []);
  assert.deepEqual(imageStopColours(" NONE "), []);
  assert.deepEqual(
    bytes(
      imageStopColours(
        "linear-gradient(135deg, #7c3aed 0%, rgba(245, 158, 11, 0.4) 70% 80%)",
      ),
    ),
    [["124,58,237/1", "245,158,11/0.4"]],
  );
  assert.deepEqual(
    bytes(imageStopColours("linear-gradient(to left, #000000, #ffffff)")),
    [["0,0,0/1", "255,255,255/1"]],
  );
  assert.deepEqual(
    bytes(imageStopColours("linear-gradient(#000000 10%, 30%, #ffffff 90%)")),
    [["0,0,0/1", "255,255,255/1"]],
  );
  assert.deepEqual(
    bytes(
      imageStopColours(
        "radial-gradient(900px 600px at 85% -10%, rgba(1, 2, 3, 0.055), transparent 70%)",
      ),
    ),
    [["1,2,3/0.055", "0,0,0/0"]],
  );
});

await test("an image of several layers gives one list per layer in the order written, and the commas inside a function do not split a layer; a reader that splits on every comma, or merges the layers, fails it", () => {
  const layers = imageStopColours(
    "radial-gradient(60% 60% at 0% 0%, rgba(1, 2, 3, 0.5), transparent 70%), radial-gradient(closest-side, #ffffff, #000000), repeating-linear-gradient(-45deg, transparent 0 2px, #101010 2px 4px), conic-gradient(from 90deg at 50% 50%, #ff0000, #00ff00)",
  );
  assert.equal(layers?.length, 4);
  assert.deepEqual(
    layers?.map((layer) => layer.length),
    [2, 2, 2, 2],
  );
  assert.deepEqual(bytes(layers)?.[2], ["0,0,0/0", "16,16,16/1"]);
});

await test("an image the reader cannot read is undefined, not a guess: a stop colour that is a keyword, a function the DMS does not evaluate or a space-separated rgb, a layer that is not a gradient, or no text; a reader that skips such a stop leaves it out of the contrast check", () => {
  for (const image of [
    "linear-gradient(135deg, red 0%, #ffffff 100%)",
    "linear-gradient(135deg, rgb(1 2 3 / 0.5) 0%, #ffffff 100%)",
    "linear-gradient(135deg, currentColor, #ffffff)",
    "linear-gradient(135deg, #ffffff 0% 5% 6%, #000000)",
    "url(https://example.com/x.png)",
    "linear-gradient(135deg, #ffffff), url(x.png)",
    "",
    "linear-gradient(135deg, #ffffff",
  ]) {
    assert.equal(imageStopColours(image), undefined, image);
  }
});

await test("a colour over another is composited source over in gamma-encoded sRGB, as CSS draws it: half-opaque white over black is mid grey, an opaque colour hides what is under it, and nothing over nothing stays transparent; a compositor that adds the alphas, or blends in linear light, fails it", () => {
  const black = opaque("#000000");
  const half = compositeOver({ rgb: [1, 1, 1], alpha: 0.5 }, black);
  assert.equal(half.alpha, 1);
  assert.deepEqual(
    half.rgb.map((channel) => Math.round(channel * 255)),
    [128, 128, 128],
  );
  assert.deepEqual(compositeOver(opaque("#7c3aed"), black), opaque("#7c3aed"));
  assert.deepEqual(compositeOver({ rgb: [1, 0, 0], alpha: 0 }, black), black);
  assert.equal(
    compositeOver({ rgb: [1, 0, 0], alpha: 0 }, { rgb: [0, 0, 0], alpha: 0 })
      .alpha,
    0,
  );
  const both = compositeOver(
    { rgb: [1, 1, 1], alpha: 0.5 },
    { rgb: [0, 0, 0], alpha: 0.5 },
  );
  assert.equal(both.alpha, 0.75);
});

await test("the surfaces of a fill are the fill and each stop composited over it, whatever the stop's position: a translucent stop darkens the fill it sits on, a transparent one is the fill, and none is the fill alone; a helper that drops the fill, or that reads a translucent stop as opaque, fails it", () => {
  const fill = opaque("#ffffff");
  assert.deepEqual(fillSurfaces(fill, "none"), [fill]);
  assert.deepEqual(
    fillSurfaceTexts(
      "#ffffff",
      "linear-gradient(135deg, #000000 0%, rgba(0, 0, 0, 0.5) 50%, transparent 100%)",
    )?.slice(0, 4),
    ["#ffffff", "#000000", "#808080", "#ffffff"],
  );
  assert.equal(
    fillSurfaces(fill, "linear-gradient(135deg, red, blue)"),
    undefined,
  );
  assert.equal(fillSurfaceTexts("not a colour", "none"), undefined);
});

const RED_TO_GREEN = "linear-gradient(135deg, #ff0000 0%, #00ff00 100%)";

/**
 * @param {readonly string[] | undefined} surfaces
 * @param {string} ink
 */
const worstOn = (surfaces, ink) =>
  Math.min(...(surfaces ?? []).map((surface) => wcagContrast(ink, surface)));

await test("the surfaces of a fill also hold the colours between the stops, as CSS interpolates them: black reads at 5.25 on the red stop and 15.3 on the green one, and at 3.94 a little way between; a helper that lists the stops only reports the ink as reading at 5.25", () => {
  const surfaces = fillSurfaceTexts("#ffffff", RED_TO_GREEN);
  assert.ok(surfaces && surfaces.length > 3);
  assert.deepEqual(surfaces?.slice(0, 3), ["#ffffff", "#ff0000", "#00ff00"]);
  assert.ok(Math.abs(worstOn(surfaces?.slice(1, 3), "#000000") - 5.25) < 0.01);
  assert.ok(Math.abs(worstOn(surfaces?.slice(1), "#000000") - 3.94) < 0.02);
});

await test("a gradient is interpolated in the space it names and in premultiplied sRGB when it names none: the middle of red to green is #808000 in sRGB, #bcbc00 in linear light, and a hue path or an oklab or oklch space changes it; an interpolation that is always sRGB fails it, and a space the DMS does not evaluate is undefined, not a guess", () => {
  const middle = (/** @type {string} */ image) =>
    fillSurfaceTexts("#ffffff", image)?.[3 + 15];
  assert.equal(middle("linear-gradient(#ff0000, #00ff00)"), "#808000");
  assert.equal(middle("linear-gradient(in srgb, #ff0000, #00ff00)"), "#808000");
  assert.equal(
    middle("linear-gradient(to right in srgb-linear, #ff0000, #00ff00)"),
    "#bcbc00",
  );
  assert.equal(
    middle("linear-gradient(in oklab, #ff0000, #00ff00)"),
    "#d0a800",
  );
  assert.equal(
    middle("linear-gradient(in srgb-linear, #1d4ed8, #facc15)"),
    "#b99e9f",
  );
  assert.equal(
    middle("linear-gradient(in oklab, #1d4ed8, #facc15)"),
    "#8999a5",
  );
  assert.equal(
    middle("linear-gradient(in oklch, #1d4ed8, #facc15)"),
    "#00ba97",
  );
  assert.equal(
    middle("linear-gradient(in oklab, #111827, #f9fafb)"),
    "#7a808a",
  );
  assert.equal(
    middle("linear-gradient(in oklab, rgba(225, 29, 72, 0.5), #0f172a)"),
    "#7d5c69",
  );
  assert.equal(
    middle("linear-gradient(in oklch, #808080, #2563eb)"),
    "#5677b8",
  );
  for (const space of ["lab", "display-p3", "hsl", "xyz"]) {
    assert.equal(
      fillSurfaces(
        opaque("#ffffff"),
        `linear-gradient(in ${space}, #ff0000, #00ff00)`,
      ),
      undefined,
      space,
    );
  }
});

/** @param {string} hex @returns {number} The oklch hue of an sRGB colour, in degrees. */
const oklchHue = (hex) => {
  const [, a, b] = srgbToOklab(srgb(hex).components);
  return ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
};

await test("each hue method of an oklch gradient goes the way it names: red (29 degrees) to lime (142) is 86 degrees halfway by the shorter or the increasing path and 266 by the longer or the decreasing one, and lime to red reverses increasing and decreasing; the tolerance covers the clipping of the out-of-gamut middle to sRGB, so swapping shorter and longer, or increasing and decreasing, or ignoring the method, fails it", () => {
  const halfway = (/** @type {string} */ method, /** @type {string} */ ends) =>
    oklchHue(
      fillSurfaceTexts(
        "#ffffff",
        `linear-gradient(in oklch${method}, ${ends})`,
      )?.[3 + 15] ?? "#000000",
    );
  const near = (/** @type {number} */ hue, /** @type {number} */ target) =>
    Math.abs(((hue - target + 540) % 360) - 180) < 25;
  const redToLime = "#ff0000, #00ff00";
  const limeToRed = "#00ff00, #ff0000";
  assert.ok(near(halfway("", redToLime), 86));
  assert.ok(near(halfway(" shorter hue", redToLime), 86));
  assert.ok(near(halfway(" longer hue", redToLime), 266));
  assert.ok(near(halfway(" increasing hue", redToLime), 86));
  assert.ok(near(halfway(" decreasing hue", redToLime), 266));
  assert.ok(near(halfway(" increasing hue", limeToRed), 266));
  assert.ok(near(halfway(" decreasing hue", limeToRed), 86));
});

await test("a transparent stop fades the colour without shifting it, and a hard stop shows nothing between its two sides: the surfaces of white to transparent over white are white all along, and those of a hard black to white stop are black and white only; a sampler that interpolates a transparent stop as black, or fills a hard stop with grey, fails it", () => {
  const faded = fillSurfaceTexts(
    "#ffffff",
    "linear-gradient(#ffffff, transparent)",
  );
  assert.deepEqual([...new Set(faded)], ["#ffffff"]);
  for (const image of [
    "linear-gradient(#000000 0%, #000000 50%, #ffffff 50%, #ffffff 100%)",
    "linear-gradient(#000000 0% 50%, #ffffff 50% 100%)",
  ]) {
    assert.deepEqual(
      [...new Set(fillSurfaceTexts("#808080", image))].sort(),
      ["#000000", "#808080", "#ffffff"],
      image,
    );
  }
  assert.ok(
    new Set(
      fillSurfaceTexts("#808080", "linear-gradient(#000000 0%, #ffffff 100%)"),
    ).size > 3,
  );
});

await test("one stop at two positions is a flat stripe, but a whole turn of hues when the gradient takes the longer hue, as CSS draws it; a sampler that never looks between the two positions reads the turn as flat and fails it", () => {
  const surfaces = (/** @type {string} */ how) =>
    new Set(
      fillSurfaceTexts("#cc3333", `linear-gradient(${how}, #cc3333 0% 100%)`),
    );
  assert.deepEqual([...surfaces("in oklch")], ["#cc3333"]);
  const turn = [...surfaces("in oklch longer hue")].map(oklchHue);
  assert.ok(turn.some((hue) => hue > 120 && hue < 160));
  assert.ok(turn.some((hue) => hue > 240 && hue < 280));
});
