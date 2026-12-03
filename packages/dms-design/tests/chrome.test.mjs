import assert from "node:assert/strict";
import test from "node:test";
import { chromeCss, compileDesign, dmsDefaultDesign } from "../dist/index.js";

await test("the chrome rule declares every radius variable of the DMS default, resolved (fails when a family is dropped or a value still reads the inherited unit)", () => {
  const dms = dmsDefaultDesign();
  const declared = Object.keys(
    compileDesign(dms.sources, dms).resolved.light,
  ).filter((variable) => /radius/u.test(variable));
  const css = chromeCss(dms);
  assert.match(css, /^@layer dms \{\n {2}\[data-dms-chrome\] \{\n/u);
  for (const variable of declared)
    assert.match(css, new RegExp(`\\n {4}${variable}: [^;]+;`, "u"));
  assert.match(css, /--ui-radius: calc\(0\.5rem \/ 1\.5\);/u);
  assert.match(css, /--radius-lg: calc\(calc\(0\.5rem \/ 1\.5\) \* 2\);/u);
  assert.doesNotMatch(css, /var\(--ui-radius\)/u);
});
