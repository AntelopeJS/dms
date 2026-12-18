import { RuleTester } from "eslint";
import dms from "../src/index.mjs";
import { EMAIL_FILE } from "./helpers/email.mjs";
import { passes, typescript, vue } from "./helpers.mjs";

const rule = dms.rules["no-mono-outside-code"];
const css = new RuleTester({ plugins: { dms }, language: "dms/css" });
const MESSAGE =
  "font-mono is the code font: put code in <code>, <pre>, <kbd> or <samp>; use font-label for labels, IDs, counts and metadata, font-data for values and amounts.";

/**
 * @typedef {{ from: string, label: string, data: string }} Swap One reported place: the text of the markup, the text its fix writes and the text its suggestion writes. `from` is unique in the markup.
 */

/**
 * @param {string} name
 * @param {string} code A whole file.
 * @param {Swap[]} swaps The reported places in order.
 * @param {string} filename
 * @returns {import("eslint").RuleTester.InvalidTestCase} A file whose fix writes each `label` and whose suggestion writes one `data` at a time.
 */
function fontsIn(name, code, swaps, filename) {
  let output = code;
  for (const { from, label } of swaps) output = output.replace(from, label);
  return {
    name,
    filename,
    code,
    errors: swaps.map(({ from, data }) => ({
      message: MESSAGE,
      suggestions: [
        {
          desc: `Use ${data.match(/[\w:!-]*font-data!?/)?.[0] ?? data}.`,
          output: code.replace(from, data),
        },
      ],
    })),
    output,
  };
}

/**
 * @param {string} name
 * @param {string} html The markup of a template.
 * @param {Swap[]} swaps
 * @returns {import("eslint").RuleTester.InvalidTestCase} A template whose fix and suggestions write the swaps.
 */
function fonts(name, html, swaps) {
  return fontsIn(name, `<template>${html}</template>`, swaps, "Card.vue");
}

vue.run("no-mono-outside-code in a class", rule, {
  valid: [
    passes(
      "font-label, font-data and the other families pass; a reader that matched font-* reports them",
      '<div class="font-label font-data font-sans font-medium font-semibold font-(--font-sans) font-[var(--font-label)] font-(family-name:--font-data)" />',
    ),
    passes(
      "a class on code, pre, kbd and samp passes, because preflight gives them the mono font; a reader that exempted only code reports the rest",
      '<code class="font-mono" /><pre class="p-2 font-mono" /><kbd class="hover:font-mono" /><samp class="font-(--font-mono)" />',
    ),
    passes(
      "a dynamic class on code content passes",
      "<code :class=\"[ready ? 'font-mono' : '']\" />",
    ),
    {
      name: "an e-mail file reports nothing, because a mail client reads no variable",
      filename: EMAIL_FILE,
      code: '<template><p class="font-mono" /></template>',
    },
  ],
  invalid: [
    fonts(
      "font-mono is font-label, with font-data as a suggestion",
      '<div class="font-mono" />',
      [{ from: "font-mono", label: "font-label", data: "font-data" }],
    ),
    fonts(
      "a variant prefix stays on the fix and on the suggestion",
      '<div class="hover:font-mono md:dark:font-mono" />',
      [
        {
          from: "hover:font-mono",
          label: "hover:font-label",
          data: "hover:font-data",
        },
        {
          from: "md:dark:font-mono",
          label: "md:dark:font-label",
          data: "md:dark:font-data",
        },
      ],
    ),
    fonts("an important mark before the class", '<div class="!font-mono" />', [
      { from: "!font-mono", label: "!font-label", data: "!font-data" },
    ]),
    fonts("an important mark after the class", '<div class="font-mono!" />', [
      { from: "font-mono!", label: "font-label!", data: "font-data!" },
    ]),
    fonts(
      "the arbitrary forms that read --font-mono report too; a reader that matched the literal font-mono misses them",
      '<div class="font-(--font-mono) font-[var(--font-mono)] font-(family-name:--font-mono) font-[family-name:var(--font-mono)]" />',
      [
        {
          from: "font-(--font-mono)",
          label: "font-label",
          data: "font-data",
        },
        {
          from: "font-[var(--font-mono)]",
          label: "font-label",
          data: "font-data",
        },
        {
          from: "font-(family-name:--font-mono)",
          label: "font-label",
          data: "font-data",
        },
        {
          from: "font-[family-name:var(--font-mono)]",
          label: "font-label",
          data: "font-data",
        },
      ],
    ),
    fonts(
      "a class on a child of code is not code content; a reader that exempted every descendant of code misses it",
      '<code class="font-mono"><span class="font-mono" /></code>',
      [
        {
          from: '<span class="font-mono"',
          label: '<span class="font-label"',
          data: '<span class="font-data"',
        },
      ],
    ),
    fonts(
      "a div inside pre reports, since only the element that carries the class counts",
      '<pre><div class="font-mono" /></pre>',
      [
        {
          from: '<div class="font-mono"',
          label: '<div class="font-label"',
          data: '<div class="font-data"',
        },
      ],
    ),
    fonts(
      "a component named Code is a component, not the code element",
      '<Code class="font-mono" />',
      [
        {
          from: '<Code class="font-mono"',
          label: '<Code class="font-label"',
          data: '<Code class="font-data"',
        },
      ],
    ),
  ],
});

typescript.run("no-mono-outside-code in a script", rule, {
  valid: [
    {
      name: "the label and data fonts pass",
      filename: "card.ts",
      code: 'export const card = tv({ slots: { base: "font-label", value: "font-data" } });',
    },
  ],
  invalid: [
    fontsIn(
      "a tv() slot and a template literal report, with no code element to exempt them",
      'export const card = tv({ slots: { base: "font-mono text-xs", id: "font-mono" } });\nexport const monoClass = `font-mono ${x}`;',
      [
        {
          from: '"font-mono text-xs"',
          label: '"font-label text-xs"',
          data: '"font-data text-xs"',
        },
        {
          from: 'id: "font-mono"',
          label: 'id: "font-label"',
          data: 'id: "font-data"',
        },
        {
          from: "`font-mono ${x}`",
          label: "`font-label ${x}`",
          data: "`font-data ${x}`",
        },
      ],
      "card.ts",
    ),
  ],
});

css.run("no-mono-outside-code in a stylesheet", rule, {
  valid: [
    {
      name: "font-label in an @apply passes, and a font-family declaration is no class",
      filename: "main.css",
      code: ".a { @apply font-label; font-family: var(--font-mono); }\n",
    },
  ],
  invalid: [
    fontsIn(
      "an @apply of font-mono is font-label",
      ".a { @apply text-xs font-mono; }\n",
      [{ from: "font-mono", label: "font-label", data: "font-data" }],
      "main.css",
    ),
  ],
});

vue.run("no-mono-outside-code in a <style> block", rule, {
  valid: [],
  invalid: [
    fontsIn(
      "an @apply in a <style> block is a class list",
      "<template><p /></template>\n<style>\n.a { @apply font-mono; }\n</style>\n",
      [{ from: "font-mono", label: "font-label", data: "font-data" }],
      "Card.vue",
    ),
  ],
});
