import assert from "node:assert/strict";
import test from "node:test";
import { importTailwind } from "../dist/index.js";
import { cssAt, placedFrom } from "./helpers/designs.mjs";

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

await test("under the shadcn vocabulary, variables outside the table stay unmapped without suffix matching or guessing, and their @theme inline bindings stay leftovers", () => {
  const proposal = importTailwind(`
    @theme inline {
      --color-chart-1: var(--chart-1);
      --color-sidebar-border: var(--sidebar-border);
      --color-sidebar-primary: var(--sidebar-primary);
    }
    :root {
      --primary: oklch(0.205 0 0);
      --primary-foreground: oklch(0.985 0 0);
      --muted-foreground: oklch(0.556 0 0);
      --popover: oklch(1 0 0);
      --destructive: oklch(0.577 0.245 27.325);
      --chart-1: oklch(0.87 0 0);
      --sidebar-border: oklch(0.922 0 0);
      --sidebar-primary: oklch(0.205 0 0);
      --sidebar-foreground: oklch(0.145 0 0);
      --sidebar-accent: oklch(0.97 0 0);
    }
  `);
  assert.equal(proposal.vocabulary, "shadcn");
  assert.deepEqual(Object.keys(proposal.roles).sort(), ["error", "primary"]);
  for (const id of [
    "--chart-1",
    "--sidebar-border",
    "--sidebar-primary",
    "--sidebar-foreground",
    "--sidebar-accent",
  ]) {
    const row = proposal.rows.find((entry) => entry.id === id);
    assert.ok(row !== undefined, id);
    assert.equal(row.target, undefined, id);
    assert.equal(row.confidence, 0, id);
  }
  assert.deepEqual(
    proposal.leftovers.map(({ source, kind }) => [source, kind]),
    [
      ["--color-chart-1", "binding"],
      ["--color-sidebar-border", "binding"],
      ["--color-sidebar-primary", "binding"],
    ],
  );
});
