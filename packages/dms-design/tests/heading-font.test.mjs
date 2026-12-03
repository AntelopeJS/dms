import assert from "node:assert/strict";
import test from "node:test";
import { compileDesign, dmsDefaultDesign } from "../dist/index.js";
import { blockOf, tokensDesign } from "./helpers/designs.mjs";

const dms = dmsDefaultDesign();

/** @param {object} base */
const compiledWith = (base) =>
  compileDesign([...dms.sources, tokensDesign({ base })], dms);

await test("headings read --font-heading, which is the body font until a design sets it: in the CSS, the Tailwind theme, the resolved values and the public contract; a default that gives headings a font of their own, or leaves the variable out, fails it", () => {
  const compiled = compileDesign(dms.sources, dms);
  assert.equal(
    blockOf(compiled.css, ":root, :host").get("--font-heading"),
    "var(--font-sans)",
  );
  assert.match(compiled.tailwindTheme, /--font-heading: var\(--font-sans\);/u);
  for (const values of [compiled.resolved.light, compiled.resolved.dark]) {
    assert.equal(values["--font-heading"], values["--font-sans"]);
  }
  const heading = compiled.publicVariables.find(
    ({ name }) => name === "--font-heading",
  );
  assert.equal(heading?.token, undefined);
  assert.match(heading?.description ?? "", /body font/u);
});

await test("a font.heading token pins the heading font and leaves the body font alone, and a design that changes only the body font moves the headings with it; a slot that copies the body font's value at build time, or a token that also sets the body, fails it", () => {
  const pinned = compiledWith({
    font: {
      heading: {
        $type: "fontFamily",
        $value: ["Fraunces", "Georgia", "serif"],
      },
    },
  });
  assert.equal(
    pinned.resolved.light["--font-heading"],
    '"Fraunces", "Georgia", serif',
  );
  assert.equal(
    pinned.resolved.light["--font-sans"],
    compileDesign(dms.sources, dms).resolved.light["--font-sans"],
  );
  assert.equal(
    pinned.publicVariables.find(({ name }) => name === "--font-heading")?.token,
    "font.heading",
  );

  const body = compiledWith({
    font: { sans: { $type: "fontFamily", $value: ["Inter", "sans-serif"] } },
  });
  assert.equal(body.resolved.light["--font-heading"], '"Inter", sans-serif');
  assert.equal(
    blockOf(body.css, ":root, :host").get("--font-heading"),
    "var(--font-sans)",
  );
});
