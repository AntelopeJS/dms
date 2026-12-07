import assert from "node:assert/strict";
import test from "node:test";
import {
  applyImport,
  compileDesign,
  importFigma,
  importTailwind,
  importTokensStudio,
} from "../dist/index.js";
import { blockOf, designOf } from "./helpers/designs.mjs";

const FORMULAS = {
  light: { "--ui-primary": "var(--ui-color-primary-700)" },
  dark: { "--ui-primary": "var(--ui-color-primary-400)" },
};

/** @param {Record<string, string>} files */
const blocks = (files) => {
  const design = designOf(files);
  assert.ok(design !== undefined);
  const { css } = compileDesign([design], { formulas: FORMULAS });
  return { light: blockOf(css, ":root"), dark: blockOf(css, ".dark") };
};

/**
 * The contexts that declare a token of `path`: `base` for the set, else the axis context.
 * @param {Record<string, string>} files
 * @param {(path: string) => boolean} matches
 */
const contextsOf = (files, matches) => {
  const design = designOf(files);
  assert.ok(design !== undefined);
  return [
    ...new Set(
      design.layers
        .filter((layer) => layer.tokens.some((token) => matches(token.path)))
        .map((layer) => layer.when?.context ?? "base"),
    ),
  ];
};

const SOURCES = {
  "a Tailwind :root without .dark": () =>
    importTailwind(
      ":root { --primary: oklch(0.55 0.2 260); --background: #fff; }",
    ),
  "a single-mode Figma export": () =>
    importFigma([
      {
        name: "brand.json",
        text: JSON.stringify({
          Brand: { Primary: { $type: "color", $value: "#3355aa" } },
        }),
      },
    ]),
  "a Tokens Studio export without themes": () =>
    importTokensStudio(
      JSON.stringify({
        core: { brand: { primary: { $type: "color", $value: "#3355aa" } } },
      }),
    ),
};

await test("a role color a single-mode source gives pins the role's variable in light only, and dark keeps the DMS formula over the generated palette; an apply that pins it in the base set, for both themes, fails it", () => {
  for (const [name, run] of Object.entries(SOURCES)) {
    const proposal = run();
    assert.equal(proposal.roles.primary?.kind, "color", name);
    const files = applyImport(proposal);
    assert.deepEqual(
      contextsOf(files, (path) => path === "ui.primary"),
      ["light"],
      name,
    );
    const { light, dark } = blocks(files);
    assert.notEqual(
      light.get("--ui-primary"),
      "var(--ui-color-primary-700)",
      name,
    );
    assert.equal(dark.get("--ui-primary"), "var(--ui-color-primary-400)", name);
  }
});

await test("the palette of a single-mode role color stays in the base set, so both themes read its steps; an apply that moves the palette to light fails it", () => {
  const files = applyImport(SOURCES["a Tailwind :root without .dark"]());
  assert.deepEqual(
    contextsOf(files, (path) => path.startsWith("color.primary.")),
    ["base"],
  );
});
