import assert from "node:assert/strict";
import test from "node:test";
import { compileDesign, dmsDefaultDesign } from "../dist/index.js";
import { tokensDesign } from "./helpers/designs.mjs";

const dms = dmsDefaultDesign();

/**
 * @param {Record<string, unknown>} [components]
 * @param {object} [base]
 */
const compiledWith = (components = {}, base = {}) =>
  compileDesign(
    [...dms.sources, tokensDesign({ base, theme: { components } })],
    dms,
  );

await test("one setting draws the card radius: the card atom's radius sets --dms-radius-card over the token, and the token sets it alone (fails when the atom styles only UCard's root and leaves --dms-radius-card at the token)", () => {
  /** @param {string} css */
  const declared = (css) =>
    [...css.matchAll(/--dms-radius-card: ([^;]+);/gu)].map((match) =>
      String(match[1]),
    );
  const base = declared(compiledWith().css);
  assert.ok(base.length > 0);
  assert.ok(base.every((value) => value !== "0"));
  const atom = declared(
    compiledWith({ card: { "*": { radius: "none" } } }).css,
  );
  assert.ok(atom.length > 0);
  assert.ok(atom.every((value) => value === "0"));
  const token = compileDesign(
    [
      ...dms.sources,
      tokensDesign({
        base: {
          dms: {
            "radius-card": {
              $type: "dimension",
              $value: { value: 3, unit: "px" },
            },
          },
        },
        theme: { components: {} },
      }),
    ],
    dms,
  );
  assert.ok(declared(token.css).every((value) => value === "3px"));
  const both = declared(
    compiledWith(
      { card: { "*": { radius: "lg" } } },
      {
        dms: {
          "radius-card": {
            $type: "dimension",
            $value: { value: 3, unit: "px" },
          },
        },
      },
    ).css,
  );
  assert.ok(both.every((value) => value === "var(--radius-lg)"));
});
