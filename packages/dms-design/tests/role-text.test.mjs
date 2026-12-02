import assert from "node:assert/strict";
import test from "node:test";
import { compileDesign, dmsDefaultDesign } from "../dist/index.js";
import { wcagContrast } from "./helpers/contrast.mjs";

const ROLES = ["primary", "secondary", "success", "info", "warning", "error"];

await test("each role's text on the DMS default's background reads at 4.5:1 or more in light and in dark; secondary left undeclared, which Nuxt UI paints violet 500 at 4.40:1 on white, fails it", () => {
  const dms = dmsDefaultDesign();
  const { resolved } = compileDesign(dms.sources, dms);
  for (const scheme of /** @type {const} */ (["light", "dark"])) {
    const values = resolved[scheme];
    const background = values["--ui-bg"];
    assert.ok(background !== undefined, `${scheme} --ui-bg`);
    for (const role of ROLES) {
      const text = values[`--ui-${role}`];
      assert.ok(text !== undefined, `${scheme} --ui-${role} is not declared`);
      const ratio = wcagContrast(text, background);
      assert.ok(
        ratio >= 4.5,
        `${scheme} --ui-${role} ${text} on ${background} reads at ${ratio.toFixed(2)}:1`,
      );
    }
  }
});
