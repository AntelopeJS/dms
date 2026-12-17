import assert from "node:assert/strict";
import test from "node:test";
import { compileDesign, dmsDefaultDesign } from "../dist/index.js";
import { blockOf, tokensDesign } from "./helpers/designs.mjs";
import { tailwindBuild } from "./helpers/tailwind.mjs";

const dms = dmsDefaultDesign();

/** @param {object} base */
const compiledWith = (base) =>
  compileDesign([...dms.sources, tokensDesign({ base })], dms);

/**
 * @param {string} css
 * @param {string} selector
 * @returns {string}
 */
const ruleOf = (css, selector) => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? "" : css.slice(start, css.indexOf("}", start) + 1);
};

const NAMED = [
  "--border-width-thin",
  "--border-width-thick",
  "--radius-pill",
  "--font-data",
  "--font-label",
  "--default-border-width",
  "--default-ring-width",
];

await test("the DMS default sets the border width to 1px, the thick width to twice it, the pill radius to full rounding, the data font to the body font and the label font to the code font, in the CSS, the resolved values and the public contract, and names them for Tailwind without the radius scale; a default that changes one of them, hard-codes the thick width, or names --radius-xs to --radius-xl, which Tailwind would inline into Nuxt UI's rounded classes, fails it", () => {
  const compiled = compileDesign(dms.sources, dms);
  const base = blockOf(compiled.css, ":root, :host");
  assert.equal(base.get("--border-width-thin"), "1px");
  assert.equal(
    base.get("--border-width-thick"),
    "calc(var(--border-width-thin) * 2)",
  );
  assert.equal(base.get("--radius-pill"), "calc(infinity * 1px)");
  assert.equal(base.get("--font-data"), "var(--font-sans)");
  assert.equal(base.get("--font-label"), "var(--font-mono)");
  assert.equal(base.get("--default-border-width"), "var(--border-width-thin)");
  assert.equal(base.get("--default-ring-width"), "var(--border-width-thin)");
  for (const values of [compiled.resolved.light, compiled.resolved.dark]) {
    assert.equal(values["--border-width-thin"], "1px");
    assert.equal(values["--border-width-thick"], "calc(1px * 2)");
    assert.equal(values["--default-border-width"], "1px");
    assert.equal(values["--font-data"], values["--font-sans"]);
    assert.equal(values["--font-label"], values["--font-mono"]);
  }
  const named = [...compiled.tailwindTheme.matchAll(/^ {2}(--[\w-]+):/gmu)].map(
    (match) => match[1],
  );
  for (const variable of NAMED) {
    assert.ok(named.includes(variable), `${variable} is named`);
  }
  assert.deepEqual(
    named.filter((variable) => variable?.startsWith("--radius-")),
    ["--radius-pill"],
  );
  const contract = new Map(
    compiled.publicVariables.map((variable) => [variable.name, variable]),
  );
  assert.equal(contract.get("--border-width-thin")?.token, "border-width.thin");
  assert.equal(contract.get("--border-width-thin")?.type, "dimension");
  for (const variable of [
    "--border-width-thick",
    "--radius-pill",
    "--font-data",
    "--font-label",
  ]) {
    assert.equal(contract.get(variable)?.token, undefined, variable);
    assert.ok(contract.get(variable)?.description, variable);
  }
});

await test("in a Tailwind v4 build, the theme of the DMS default gives border-thin, border-thick, their per-side forms, divide-y-thin, rounded-pill and its per-corner forms, font-data and font-label, each reading its variable so a design system's token moves it, and gives the bare border and ring the thin width; a theme that leaves one out, inlines a value, or leaves the bare border at 1px fails it", async () => {
  const { tailwindTheme } = compileDesign(dms.sources, dms);
  const css = await tailwindBuild(tailwindTheme, [
    "border",
    "border-thin",
    "border-thick",
    "border-x-thin",
    "border-b-thick",
    "divide-y-thin",
    "divide-x-thick",
    "divide-y",
    "ring",
    "ring-2",
    "rounded-pill",
    "rounded-t-pill",
    "rounded-ss-pill",
    "rounded-md",
    "font-data",
    "font-label",
  ]);
  for (const [selector, declaration] of [
    [".border", "border-width: var(--border-width-thin);"],
    [".border-thin", "border-width: var(--border-width-thin, 1px);"],
    [
      ".border-thick",
      "border-width: var(--border-width-thick, calc(var(--border-width-thin) * 2));",
    ],
    [".border-x-thin", "border-inline-width: var(--border-width-thin, 1px);"],
    [
      ".border-b-thick",
      "border-bottom-width: var(--border-width-thick, calc(var(--border-width-thin) * 2));",
    ],
    [
      ".rounded-pill",
      "border-radius: var(--radius-pill, calc(infinity * 1px));",
    ],
    [
      ".rounded-t-pill",
      "border-top-left-radius: var(--radius-pill, calc(infinity * 1px));",
    ],
    [
      ".rounded-ss-pill",
      "border-start-start-radius: var(--radius-pill, calc(infinity * 1px));",
    ],
    [".rounded-md", "border-radius: var(--radius-md);"],
    [".font-data", "font-family: var(--font-data, var(--font-sans));"],
    [".font-label", "font-family: var(--font-label, var(--font-mono));"],
  ]) {
    assert.ok(
      ruleOf(css, selector).includes(declaration),
      `${selector}: ${ruleOf(css, selector) || "no rule"}`,
    );
  }
  for (const [selector, declaration] of [
    [
      ":where(.divide-y-thin > :not(:last-child))",
      "border-bottom-width: calc(var(--border-width-thin, 1px) * calc(1 - var(--tw-divide-y-reverse)));",
    ],
    [
      ":where(.divide-x-thick > :not(:last-child))",
      "border-inline-end-width: calc(var(--border-width-thick, calc(var(--border-width-thin) * 2)) * calc(1 - var(--tw-divide-x-reverse)));",
    ],
    [
      ":where(.divide-y > :not(:last-child))",
      "border-bottom-width: calc(var(--border-width-thin) * calc(1 - var(--tw-divide-y-reverse)));",
    ],
    [
      ".ring",
      "--tw-ring-shadow: var(--tw-ring-inset, ) 0 0 0 calc(var(--border-width-thin) + var(--tw-ring-offset-width)) var(--tw-ring-color, currentcolor);",
    ],
    [
      ".ring-2",
      "--tw-ring-shadow: var(--tw-ring-inset, ) 0 0 0 calc(2px + var(--tw-ring-offset-width)) var(--tw-ring-color, currentcolor);",
    ],
  ]) {
    assert.ok(
      ruleOf(css, selector).includes(declaration),
      `${selector}: ${ruleOf(css, selector) || "no rule"}`,
    );
  }
});

await test("a project's border-width.thin, radius.pill, font.data and font.label tokens pin their variables, the thick width follows the thin one, and the body and code fonts stay as they were; a formula that ignores the token, a thick width that stays 2px, or a token that moves the body font fails it", () => {
  const plain = compileDesign(dms.sources, dms);
  const pinned = compiledWith({
    "border-width": {
      thin: { $type: "dimension", $value: { value: 3, unit: "px" } },
    },
    radius: {
      pill: { $type: "dimension", $value: { value: 0, unit: "px" } },
    },
    font: {
      data: { $type: "fontFamily", $value: ["Fraunces", "Georgia", "serif"] },
      label: { $type: "fontFamily", $value: ["Space Mono", "monospace"] },
    },
  });
  const base = blockOf(pinned.css, ":root, :host");
  assert.equal(base.get("--border-width-thin"), "3px");
  assert.equal(base.get("--radius-pill"), "0px");
  assert.equal(base.get("--font-data"), '"Fraunces", "Georgia", serif');
  assert.equal(base.get("--font-label"), '"Space Mono", monospace');
  assert.equal(
    base.get("--border-width-thick"),
    "calc(var(--border-width-thin) * 2)",
  );
  assert.equal(base.get("--default-border-width"), "var(--border-width-thin)");
  assert.equal(pinned.resolved.light["--border-width-thick"], "calc(3px * 2)");
  assert.equal(pinned.resolved.light["--default-border-width"], "3px");
  assert.equal(pinned.resolved.dark["--radius-pill"], "0px");
  assert.equal(
    pinned.resolved.light["--font-sans"],
    plain.resolved.light["--font-sans"],
  );
  assert.equal(
    pinned.resolved.light["--font-mono"],
    plain.resolved.light["--font-mono"],
  );
  assert.match(pinned.tailwindTheme, /^ {2}--border-width-thin: 3px;$/mu);
  assert.match(pinned.tailwindTheme, /^ {2}--radius-pill: 0px;$/mu);
  const tokens = new Map(
    pinned.publicVariables.map(({ name, token }) => [name, token]),
  );
  assert.equal(tokens.get("--border-width-thin"), "border-width.thin");
  assert.equal(tokens.get("--radius-pill"), "radius.pill");
  assert.equal(tokens.get("--font-data"), "font.data");
  assert.equal(tokens.get("--font-label"), "font.label");
});

await test("a design that changes only the body or the code font moves the data and label fonts with it, and one that sets only the thin width leaves the pill radius alone; a slot that copies a font's value at build time fails it", () => {
  const body = compiledWith({
    font: {
      sans: { $type: "fontFamily", $value: ["Inter", "sans-serif"] },
      mono: { $type: "fontFamily", $value: ["Fira Code", "monospace"] },
    },
  });
  assert.equal(body.resolved.light["--font-data"], '"Inter", sans-serif');
  assert.equal(body.resolved.light["--font-label"], '"Fira Code", monospace');
  const base = blockOf(body.css, ":root, :host");
  assert.equal(base.get("--font-data"), "var(--font-sans)");
  assert.equal(base.get("--font-label"), "var(--font-mono)");
  const thin = compiledWith({
    "border-width": {
      thin: { $type: "dimension", $value: { value: 2, unit: "px" } },
    },
  });
  assert.equal(thin.resolved.light["--radius-pill"], "calc(infinity * 1px)");
});
