import { RuleTester } from "eslint";
import dms from "../src/index.mjs";
import { fixed, fixedFile } from "./helpers/fixes.mjs";
import { EMAIL_FILE } from "./helpers/email.mjs";
import { passes, typescript, vue } from "./helpers.mjs";

const rule = dms.rules["no-raw-border-width"];
const css = new RuleTester({ plugins: { dms }, language: "dms/css" });
const REASON =
  "border widths come from --border-width-thin and --border-width-thick";

/**
 * @param {string} replacement
 * @param {string} token
 * @returns {string} The message of a class that has a fix.
 */
const useClass = (replacement, token) =>
  `Use ${replacement} instead of '${token}': ${REASON}.`;

/**
 * @param {string} token
 * @param {string} root
 * @returns {string} The message of a class that has no token.
 */
const rawClass = (token, root) =>
  `'${token}' is a raw border width: use ${root}-thin, ${root}-thick, or a calc on var(--border-width-thin).`;

/**
 * @param {string} quoted
 * @returns {string} The message of a declaration that has no token.
 */
const rawValue = (quoted) =>
  `'${quoted}' is a raw border width: use var(--border-width-thin), var(--border-width-thick), or a calc on var(--border-width-thin).`;

const THIN = "var(--border-width-thin)";
const THICK = "var(--border-width-thick)";

vue.run("no-raw-border-width in a class", rule, {
  valid: [
    passes(
      "a zero, a colour, a style and a variable are no literal width; a reader that took every border-* class for a width reports them",
      '<div class="border-0 border-t-0 border-x-0 divide-y-0 divide-x-0 border-[0px] border-default border-(--ui-border) border-primary/35 border-dashed border-t-primary border-x-transparent border-collapse border-spacing-2 divide-default divide-y-reverse divide-x-reverse divide-solid divide-primary" />',
    ),
    passes(
      "a width that reads a variable is left to no-unknown-variable; a reader that measured the brackets alone reports it",
      '<div class="border-(length:--x) border-[length:var(--x)] border-[calc(var(--border-width-thin)*1.5)] border-l-[var(--w)] divide-y-[calc(var(--border-width-thin)*3)]" />',
    ),
    passes(
      "the tokens themselves pass",
      '<div class="border-thin border-thick border-x-thin border-b-thick divide-y-thin divide-x-thick hover:border-thin" />',
    ),
    passes(
      "a colour in brackets and a negative class are no width",
      '<div class="border-[#fff] border-[color:red] -border-2" />',
    ),
    passes(
      "a string that merely contains border is no class",
      '<div title="border 1px" data-kind="a border" />',
    ),
    {
      name: "an e-mail file reports nothing, because a mail client reads no variable; a rule that ignored the file kind would report border",
      filename: EMAIL_FILE,
      code: '<template><p class="border border-b-2" /></template>',
    },
  ],
  invalid: [
    fixed(
      "a bare border is 1px: border-thin; a fix that kept the class reports it again",
      '<div class="border" />',
      [useClass("border-thin", "border")],
      '<div class="border-thin" />',
    ),
    fixed(
      "each side and axis keeps its side in the fix",
      '<div class="border-x border-y border-t border-r border-b border-l border-s border-e" />',
      [
        useClass("border-x-thin", "border-x"),
        useClass("border-y-thin", "border-y"),
        useClass("border-t-thin", "border-t"),
        useClass("border-r-thin", "border-r"),
        useClass("border-b-thin", "border-b"),
        useClass("border-l-thin", "border-l"),
        useClass("border-s-thin", "border-s"),
        useClass("border-e-thin", "border-e"),
      ],
      '<div class="border-x-thin border-y-thin border-t-thin border-r-thin border-b-thin border-l-thin border-s-thin border-e-thin" />',
    ),
    fixed(
      "1 and 2 as numbers and in brackets map to thin and thick; a fix that read only the number of the class misses the brackets",
      '<div class="border-1 border-2 border-[1px] border-[2px] border-t-2 border-x-[1px] border-b-[2px] border-[length:2px] border-[0.0625rem]" />',
      [
        useClass("border-thin", "border-1"),
        useClass("border-thick", "border-2"),
        useClass("border-thin", "border-[1px]"),
        useClass("border-thick", "border-[2px]"),
        useClass("border-t-thick", "border-t-2"),
        useClass("border-x-thin", "border-x-[1px]"),
        useClass("border-b-thick", "border-b-[2px]"),
        useClass("border-thick", "border-[length:2px]"),
        useClass("border-thin", "border-[0.0625rem]"),
      ],
      '<div class="border-thin border-thick border-thin border-thick border-t-thick border-x-thin border-b-thick border-thick border-thin" />',
    ),
    fixed(
      "a variant prefix and an important mark stay on the fixed class",
      '<div class="hover:border sm:border-b-2 [&>kbd]:border-b-2 !border border! dark:hover:!border-x-2" />',
      [
        useClass("hover:border-thin", "hover:border"),
        useClass("sm:border-b-thick", "sm:border-b-2"),
        useClass("[&>kbd]:border-b-thick", "[&>kbd]:border-b-2"),
        useClass("!border-thin", "!border"),
        useClass("border-thin!", "border!"),
        useClass("dark:hover:!border-x-thick", "dark:hover:!border-x-2"),
      ],
      '<div class="hover:border-thin sm:border-b-thick [&>kbd]:border-b-thick !border-thin border-thin! dark:hover:!border-x-thick" />',
    ),
    fixed(
      "a divide class takes its axis",
      '<div class="divide-x divide-y divide-x-2 divide-y-[1px] divide-y-[2px]" />',
      [
        useClass("divide-x-thin", "divide-x"),
        useClass("divide-y-thin", "divide-y"),
        useClass("divide-x-thick", "divide-x-2"),
        useClass("divide-y-thin", "divide-y-[1px]"),
        useClass("divide-y-thick", "divide-y-[2px]"),
      ],
      '<div class="divide-x-thin divide-y-thin divide-x-thick divide-y-thin divide-y-thick" />',
    ),
    fixed(
      "any other width reports with no fix, and the message names the tokens; a fix that rounded it to a token changes the border",
      '<div class="border-[1.5px] border-l-4 border-8 divide-y-4 border-[thick] sm:border-t-[3px]" />',
      [
        rawClass("border-[1.5px]", "border"),
        rawClass("border-l-4", "border-l"),
        rawClass("border-8", "border"),
        rawClass("divide-y-4", "divide-y"),
        rawClass("border-[thick]", "border"),
        rawClass("sm:border-t-[3px]", "border-t"),
      ],
      null,
    ),
    fixed(
      "a dynamic class binding and a script string are read as classes",
      "<div :class=\"[active ? 'border-b-2' : 'border']\" />",
      [
        useClass("border-b-thick", "border-b-2"),
        useClass("border-thin", "border"),
      ],
      "<div :class=\"[active ? 'border-b-thick' : 'border-thin']\" />",
    ),
    fixed(
      "a word that an expression of a template literal cuts is no class, so a fix never writes border-thin into border${x}",
      '<div :class="`border${edge} ${edge}border-2 border-2`" />',
      [useClass("border-thick", "border-2")],
      '<div :class="`border${edge} ${edge}border-2 border-thick`" />',
    ),
  ],
});

typescript.run("no-raw-border-width in a script", rule, {
  valid: [
    {
      name: "a variant slot with the tokens passes",
      filename: "card.ts",
      code: 'export const card = tv({ slots: { base: "border-thin border-b-thick", rule: "divide-y-thin" } });',
    },
  ],
  invalid: [
    fixedFile(
      "a tv() slot string is a class string; a reader that only read template attributes misses it",
      'export const card = tv({ slots: { base: "border rounded-md", rule: "divide-y border-b-2" } });',
      [
        useClass("border-thin", "border"),
        useClass("divide-y-thin", "divide-y"),
        useClass("border-b-thick", "border-b-2"),
      ],
      'export const card = tv({ slots: { base: "border-thin rounded-md", rule: "divide-y-thin border-b-thick" } });',
      "card.ts",
    ),
    fixedFile(
      "a template literal class is fixed in place",
      "export const frameClass = (x: string) => `border ${x} border-t-2`;",
      [
        useClass("border-thin", "border"),
        useClass("border-t-thick", "border-t-2"),
      ],
      "export const frameClass = (x: string) => `border-thin ${x} border-t-thick`;",
      "a.ts",
    ),
  ],
});

vue.run("no-raw-border-width in a declaration", rule, {
  valid: [
    passes(
      "zero, none, a keyword of the cascade, a variable, a style and a colour are no literal width",
      '<p style="border-width: 0; border: none; border: 0; border-top: 0 solid red; border-width: inherit; border-width: var(--border-width-thin); border: var(--border-width-thick) solid var(--ui-border); border-left: dashed; border-color: red; border-style: solid; border-width: calc(var(--border-width-thin) * 1.5)" />',
    ),
    passes(
      "a property that is no border width keeps its pixels",
      '<p style="outline: 1px solid red; outline-width: 2px; column-rule: 1px solid; border-radius: 4px; border-spacing: 2px" />',
    ),
    {
      name: "an e-mail file reports nothing, because a mail client drops var()",
      filename: EMAIL_FILE,
      code: '<template><p style="border: 1px solid #ccc; border-width: 2px" /></template>',
    },
  ],
  invalid: [
    fixed(
      "border-width takes thin for 1px and thick for 2px, each component on its own",
      '<p style="border-width: 1px; border-width: 2px; border-width: 1px 2px 0 var(--w)" />',
      [
        `Use ${THIN} instead of 'border-width: 1px': ${REASON}.`,
        `Use ${THICK} instead of 'border-width: 2px': ${REASON}.`,
        `Use ${THIN} for 1px in 'border-width: 1px 2px 0 var(--w)': ${REASON}.`,
        `Use ${THICK} for 2px in 'border-width: 1px 2px 0 var(--w)': ${REASON}.`,
      ],
      `<p style="border-width: ${THIN}; border-width: ${THICK}; border-width: ${THIN} ${THICK} 0 var(--w)" />`,
    ),
    fixed(
      "every longhand, physical and logical, is a border width",
      '<p style="border-top-width: 1px; border-right-width: 1px; border-bottom-width: 1px; border-left-width: 1px; border-inline-width: 1px; border-block-width: 1px; border-inline-start-width: 1px; border-inline-end-width: 1px; border-block-start-width: 1px; border-block-end-width: 1px" />',
      Array.from(
        { length: 10 },
        (_, index) =>
          `Use ${THIN} instead of '${
            [
              "border-top-width",
              "border-right-width",
              "border-bottom-width",
              "border-left-width",
              "border-inline-width",
              "border-block-width",
              "border-inline-start-width",
              "border-inline-end-width",
              "border-block-start-width",
              "border-block-end-width",
            ][index]
          }: 1px': ${REASON}.`,
      ),
      `<p style="${[
        "border-top-width",
        "border-right-width",
        "border-bottom-width",
        "border-left-width",
        "border-inline-width",
        "border-block-width",
        "border-inline-start-width",
        "border-inline-end-width",
        "border-block-start-width",
        "border-block-end-width",
      ]
        .map((property) => `${property}: ${THIN}`)
        .join("; ")}" />`,
    ),
    fixed(
      "a shorthand writes its length part only; a fix that replaced the whole value drops the style and the colour",
      '<p style="border: 1px solid var(--ui-border); border-top: 2px dashed red; border-inline-start: 1px solid" />',
      [
        `Use ${THIN} for 1px in 'border: 1px solid var(--ui-border)': ${REASON}.`,
        `Use ${THICK} for 2px in 'border-top: 2px dashed red': ${REASON}.`,
        `Use ${THIN} for 1px in 'border-inline-start: 1px solid': ${REASON}.`,
      ],
      `<p style="border: ${THIN} solid var(--ui-border); border-top: ${THICK} dashed red; border-inline-start: ${THIN} solid" />`,
    ),
    fixed(
      "an important mark stays after the fixed value",
      '<p style="border-width: 1px !important" />',
      [`Use ${THIN} instead of 'border-width: 1px !important': ${REASON}.`],
      `<p style="border-width: ${THIN} !important" />`,
    ),
    fixed(
      "a keyword and any other length report with no fix",
      '<p style="border-width: thin; border: medium solid red; border-top-width: 3px; border-left: 0.5em solid; border-width: 1px 3px" />',
      [
        rawValue("border-width: thin"),
        rawValue("border: medium solid red"),
        rawValue("border-top-width: 3px"),
        rawValue("border-left: 0.5em solid"),
        `Use ${THIN} for 1px in 'border-width: 1px 3px': ${REASON}.`,
        rawValue("border-width: 1px 3px"),
      ],
      `<p style="border-width: thin; border: medium solid red; border-top-width: 3px; border-left: 0.5em solid; border-width: ${THIN} 3px" />`,
    ),
    fixed(
      "a svg or element style attribute is read as a declaration, a :style object too",
      "<p :style=\"{ borderTopWidth: '2px', 'border-bottom': '1px solid red' }\" />",
      [
        `Use ${THICK} instead of 'borderTopWidth: 2px': ${REASON}.`,
        `Use ${THIN} for 1px in 'border-bottom: 1px solid red': ${REASON}.`,
      ],
      `<p :style="{ borderTopWidth: '${THICK}', 'border-bottom': '${THIN} solid red' }" />`,
    ),
    fixedFile(
      "a <style> block is read, scoped or not",
      "<template><p /></template>\n<style scoped>\n.a { border: 1px solid red; border-width: 2px }\n</style>\n",
      [
        `Use ${THIN} for 1px in 'border: 1px solid red': ${REASON}.`,
        `Use ${THICK} instead of 'border-width: 2px': ${REASON}.`,
      ],
      `<template><p /></template>\n<style scoped>\n.a { border: ${THIN} solid red; border-width: ${THICK} }\n</style>\n`,
      "Card.vue",
    ),
    fixedFile(
      "an @apply in a <style> block is a class list",
      "<template><p /></template>\n<style>\n.a { @apply border-b-2 rounded-md; }\n</style>\n",
      [useClass("border-b-thick", "border-b-2")],
      "<template><p /></template>\n<style>\n.a { @apply border-b-thick rounded-md; }\n</style>\n",
      "Card.vue",
    ),
  ],
});

typescript.run("no-raw-border-width in a script style", rule, {
  valid: [
    {
      name: "a token and a zero pass",
      filename: "view.ts",
      code: 'export const a = () => h("div", { style: { borderWidth: "var(--border-width-thin)", borderTopWidth: "0" } });',
    },
  ],
  invalid: [
    fixedFile(
      "an h() style object and an element style write are declarations",
      'export const a = () => h("div", { style: { borderWidth: "1px", border: "2px solid red" } });\nexport function f(el: HTMLElement) { el.style.borderBottomWidth = "1px"; }',
      [
        `Use ${THIN} instead of 'borderWidth: 1px': ${REASON}.`,
        `Use ${THICK} for 2px in 'border: 2px solid red': ${REASON}.`,
        `Use ${THIN} instead of 'borderBottomWidth: 1px': ${REASON}.`,
      ],
      `export const a = () => h("div", { style: { borderWidth: "${THIN}", border: "${THICK} solid red" } });\nexport function f(el: HTMLElement) { el.style.borderBottomWidth = "${THIN}"; }`,
      "view.ts",
    ),
  ],
});

css.run("no-raw-border-width in a stylesheet", rule, {
  valid: [
    {
      name: "tokens, zeros and colours pass",
      filename: "main.css",
      code: ".a { border: var(--border-width-thin) solid var(--ui-border); border-width: 0; border-top: none; @apply border-thin border-b-thick; }\n",
    },
    {
      name: "an e-mail stylesheet reports nothing",
      filename: "emails/mail.css",
      code: ".a { border: 1px solid #ccc; @apply border; }\n",
      settings: { dms: { email: true } },
    },
  ],
  invalid: [
    fixedFile(
      "a declaration and an @apply of a stylesheet are fixed in place",
      ".a { border: 1px solid red; border-left-width: 2px; border-top-width: 5px; @apply border-b-2 divide-y; }\n",
      [
        `Use ${THIN} for 1px in 'border: 1px solid red': ${REASON}.`,
        `Use ${THICK} instead of 'border-left-width: 2px': ${REASON}.`,
        rawValue("border-top-width: 5px"),
        useClass("border-b-thick", "border-b-2"),
        useClass("divide-y-thin", "divide-y"),
      ],
      `.a { border: ${THIN} solid red; border-left-width: ${THICK}; border-top-width: 5px; @apply border-b-thick divide-y-thin; }\n`,
      "main.css",
    ),
  ],
});

vue.run("no-raw-border-width beside the card variable", rule, {
  valid: [
    passes(
      "a border width that reads the card variable is no raw width; a rule that took the length hint for a literal reports it",
      `<div class="border-(length:--dms-card-border-width) border-[length:var(--dms-card-border-width)]" /><p style="border: var(--dms-card-border-width) solid red" />`,
    ),
  ],
  invalid: [],
});

css.run("no-raw-border-width in a stylesheet beside the card variable", rule, {
  valid: [
    {
      name: "the card variable is no raw width in a stylesheet",
      filename: "main.css",
      code: ".a { border-width: var(--dms-card-border-width); }\n",
    },
  ],
  invalid: [],
});
