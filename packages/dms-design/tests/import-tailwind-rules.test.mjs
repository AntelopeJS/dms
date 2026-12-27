import assert from "node:assert/strict";
import test from "node:test";
import { applyImport, importTailwind, resolveDesign } from "../dist/index.js";
import { designOf } from "./helpers/designs.mjs";

/**
 * @param {Record<string, string>} files
 * @param {"light" | "dark"} theme
 * @param {string} path
 */
const cssAt = (files, theme, path) => {
  const design = designOf(files);
  assert.ok(design !== undefined);
  return resolveDesign([design], { theme, contrast: "normal" }).get(path)?.css;
};

/** @param {string} css */
const placedFrom = (css) => {
  const proposal = importTailwind(css);
  return { proposal, files: applyImport(proposal) };
};

await test("the last declaration of a variable wins, a reference or a value; an import that links the references after the values gives #111111 for both and fails it", () => {
  const a = "--color-a-500: #111111;";
  for (const [b, expected] of [
    ["--color-b-500: var(--color-a-500); --color-b-500: #222222;", "#222222"],
    ["--color-b-500: #222222; --color-b-500: var(--color-a-500);", "#111111"],
  ]) {
    const { files } = placedFrom(`@theme { ${a} ${b} }`);
    assert.equal(cssAt(files, "light", "color.b.500"), expected);
  }
});

await test("a rule applies in each theme its selectors name, whatever else they name; an import that reads a rule only when all its selectors name one theme drops :root, .dark without a word and fails it", () => {
  for (const [css, light, dark] of [
    [":root, .dark { --radius-md: 9px; }", "9px", "9px"],
    [
      ":root, .light { --radius-md: 9px; } .dark { --radius-md: 3px; }",
      "9px",
      "3px",
    ],
    [
      ":root { --radius-md: 9px; } .dark, .night { --radius-md: 3px; }",
      "9px",
      "3px",
    ],
  ]) {
    const { files } = placedFrom(css);
    assert.equal(cssAt(files, "light", "radius.md"), light, css);
    assert.equal(cssAt(files, "dark", "radius.md"), dark, css);
  }
});

await test("a value under a color scheme query applies in that theme, also through a layer inside it, and one under another media query is left out with its reason; an import that reads @media print as the page's value fails it", () => {
  for (const [css, light, dark] of [
    [
      ":root { --radius-md: 9px; } @media (prefers-color-scheme: dark) { @layer base { :root { --radius-md: 3px; } } }",
      "9px",
      "3px",
    ],
    [
      ":root { --radius-md: 3px; } @media (prefers-color-scheme: light) { :root { --radius-md: 9px; } }",
      "9px",
      "3px",
    ],
  ]) {
    const { files } = placedFrom(css);
    assert.equal(cssAt(files, "light", "radius.md"), light, css);
    assert.equal(cssAt(files, "dark", "radius.md"), dark, css);
  }
  for (const query of [
    "print",
    "(min-width: 640px)",
    "not all and (prefers-color-scheme: dark)",
  ]) {
    const { proposal, files } = placedFrom(
      `:root { --radius-md: 9px; } @media ${query} { :root { --radius-md: 0px; } }`,
    );
    assert.equal(cssAt(files, "light", "radius.md"), "9px", query);
    assert.equal(cssAt(files, "dark", "radius.md"), "9px", query);
    assert.deepEqual(
      proposal.leftovers.map(({ source, kind }) => [source, kind]),
      [[`@media ${query} --radius-md`, "no-context"]],
    );
  }
});

await test("a value nested inside :root applies as the same value written at the top does; an import that reads only the declarations of the rule itself drops the dark value and fails it", () => {
  for (const [nested, light, dark] of [
    ["@variant dark { --radius-md: 3px; }", "9px", "3px"],
    ["&.dark { --radius-md: 3px; }", "9px", "3px"],
    ["@media (prefers-color-scheme: dark) { --radius-md: 3px; }", "9px", "3px"],
    ["@supports (color: red) { &.dark { --radius-md: 3px; } }", "9px", "3px"],
    ["& .card { --radius-md: 3px; }", "9px", "9px"],
  ]) {
    const { files } = placedFrom(`:root { --radius-md: 9px; ${nested} }`);
    assert.equal(cssAt(files, "light", "radius.md"), light, nested);
    assert.equal(cssAt(files, "dark", "radius.md"), dark, nested);
  }
  for (const condition of ["@media print", "@variant md"]) {
    const { proposal, files } = placedFrom(
      `:root { --radius-md: 9px; ${condition} { --radius-md: 3px; } }`,
    );
    assert.equal(cssAt(files, "light", "radius.md"), "9px", condition);
    assert.deepEqual(
      proposal.leftovers.map(({ source, kind }) => [source, kind]),
      [[`${condition} --radius-md`, "no-context"]],
    );
  }
});

await test("a value of :root wins over the one of @theme wherever each stands, as Tailwind writes @theme in a layer under it; an import that takes the last of the two gives 2px for :root before @theme and fails it", () => {
  const root = ":root { --radius-md: 1px; }";
  const theme = "@theme { --radius-md: 2px; }";
  for (const css of [`${root} ${theme}`, `${theme} ${root}`])
    assert.equal(
      cssAt(placedFrom(css).files, "light", "radius.md"),
      "1px",
      css,
    );
});
