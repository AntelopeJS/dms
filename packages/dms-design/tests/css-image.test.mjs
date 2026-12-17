import assert from "node:assert/strict";
import test from "node:test";
import {
  compositeOver,
  fillSurfaces,
  fillSurfaceTexts,
  imageStopColours,
} from "../dist/index.js";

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
    ),
    ["#ffffff", "#000000", "#808080", "#ffffff"],
  );
  assert.equal(
    fillSurfaces(fill, "linear-gradient(135deg, red, blue)"),
    undefined,
  );
  assert.equal(fillSurfaceTexts("not a colour", "none"), undefined);
});
