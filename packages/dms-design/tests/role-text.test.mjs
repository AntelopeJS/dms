import assert from "node:assert/strict";
import test from "node:test";
import { compileDesign, dmsDefaultDesign } from "../dist/index.js";
import { wcagContrast } from "./helpers/contrast.mjs";

const ROLES = ["primary", "secondary", "success", "info", "warning", "error"];
const SURFACES = [
  "--ui-bg",
  "--ui-bg-muted",
  "--ui-bg-elevated",
  "--ui-bg-accented",
];

await test("each role's text on the DMS default's background, muted, elevated and accented surfaces reads at 4.5:1 or more in light and in dark; primary and warning text on step 700 in light, at 4.17:1 and 4.43:1 on the elevated surface, and success and info text on step 700, at 4.47:1 and 4.40:1 on the accented surface, fail it", () => {
  const dms = dmsDefaultDesign();
  const { resolved } = compileDesign(dms.sources, dms);
  for (const scheme of /** @type {const} */ (["light", "dark"])) {
    const values = resolved[scheme];
    for (const surface of SURFACES) {
      const background = values[surface];
      assert.ok(background !== undefined, `${scheme} ${surface}`);
      for (const role of ROLES) {
        const text = values[`--ui-${role}`];
        assert.ok(text !== undefined, `${scheme} --ui-${role} is not declared`);
        const ratio = wcagContrast(text, background);
        assert.ok(
          ratio >= 4.5,
          `${scheme} --ui-${role} ${text} on ${surface} ${background} reads at ${ratio.toFixed(2)}:1`,
        );
      }
    }
  }
});
