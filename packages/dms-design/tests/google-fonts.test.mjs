import assert from "node:assert/strict";
import test from "node:test";
import { googleFontFace, googleFontFileName } from "../dist/index.js";

await test("the name of a face file gives back its subset and weights, for every weight a font has; a reader of three digits alone does not know the file of a font that spans to 1000 and fails it", () => {
  /** @type {import("../dist/index.js").GoogleFontFace[]} */
  const faces = [
    { subset: "latin", weights: [400, 400] },
    { subset: "latin-ext", weights: [200, 1000] },
    { subset: "latin", weights: [1, 1000] },
  ];
  for (const face of faces)
    assert.deepEqual(
      googleFontFace("Cairo Play", googleFontFileName("Cairo Play", face)),
      face,
    );
});
