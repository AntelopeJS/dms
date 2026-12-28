import assert from "node:assert/strict";
import test from "node:test";
import { parseCssColor } from "../dist/index.js";

await test("a colour CSS refuses is refused: a percentage hue, an alpha with no slash, a comma list in a function that takes none, a mixed or unitless comma list and a number past a double; a reader that splits the arguments and counts them fails it", () => {
  for (const text of [
    "hsl(50% 100% 50%)",
    "lch(50 30 50%)",
    "rgb(1 2 3 0.5)",
    "color(srgb 1 0 0 0.5)",
    "lab(50%, 1, 2)",
    "color(srgb, 1, 0, 0)",
    "rgb(1, 50%, 3)",
    "rgb(none, 0, 0)",
    "hsl(120, 50, 50)",
    "hsl(1e400 50% 50%)",
    "hsl(1e308turn 50% 50%)",
    "oklch(0.5 1e400 20)",
    "rgb(1 2 3 / 1e400)",
  ])
    assert.equal(parseCssColor(text), undefined, text);
});

await test("the forms CSS reads stay read, the alpha of both syntaxes included; a reader that takes the comma form for modern syntax, or refuses a unitless modern percentage, fails it", () => {
  const green = { colorSpace: "hsl", components: [120, 50, 50] };
  for (const text of [
    "hsl(120 50% 50%)",
    "hsl(120 50 50)",
    "hsl(120, 50%, 50%)",
    "hsla(120deg, 50%, 50%)",
    "hsl(-240 50% 50%)",
  ])
    assert.deepEqual(parseCssColor(text), green, text);
  for (const text of ["rgba(255, 0, 0, 0.5)", "rgb(100% 0 0 / 50%)"])
    assert.deepEqual(
      parseCssColor(text),
      { colorSpace: "srgb", components: [1, 0, 0], hex: "#ff0000", alpha: 0.5 },
      text,
    );
  assert.deepEqual(parseCssColor("rgb(100%, 0%, 0%)")?.components, [1, 0, 0]);
  assert.deepEqual(parseCssColor("lab(50% none 2 / none)"), {
    colorSpace: "lab",
    components: [50, "none", 2],
    alpha: 0,
  });
});
