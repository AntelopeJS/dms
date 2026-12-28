import { RuleTester } from "eslint";
import dms from "../src/index.mjs";
import { fixed, fixedFile } from "./helpers/fixes.mjs";
import { EMAIL_FILE, mail } from "./helpers/email.mjs";
import { passes, typescript, vue } from "./helpers.mjs";

const rule = dms.rules["no-fixed-card-frame"];
const css = new RuleTester({ plugins: { dms }, language: "dms/css" });
const RADIUS = "rounded-(--dms-radius-card)";
const WIDTH = "border-(length:--dms-card-border-width)";
const RADIUS_REASON =
  "a card takes its corner radius from --dms-radius-card, which the design themes";
const WIDTH_REASON =
  "a card takes its border width from --dms-card-border-width, which the design's surface atom sets";
const CARD_MARKS = "bg-(--dms-surface-card) border-default";

/**
 * @param {string} replacement
 * @param {string} token
 * @param {string} reason
 * @returns {string} The message of a fixed radius or border width.
 */
const fix = (replacement, token, reason) =>
  `Use ${replacement} instead of '${token}': ${reason}.`;

/**
 * @param {string} token
 * @param {string} [prefix]
 * @param {string} [suffix]
 * @returns {string} The message of a fixed radius class.
 */
const radius = (token, prefix = "", suffix = "") =>
  fix(`${prefix}${RADIUS}${suffix}`, token, RADIUS_REASON);

/**
 * @param {string} token
 * @param {string} [prefix]
 * @param {string} [suffix]
 * @returns {string} The message of a fixed border width class.
 */
const width = (token, prefix = "", suffix = "") =>
  fix(`${prefix}${WIDTH}${suffix}`, token, WIDTH_REASON);

vue.run("no-fixed-card-frame in a class", rule, {
  valid: [
    passes(
      "a control with no card mark keeps its radius and width; a rule that reported every rounded and border class reports it",
      '<button class="rounded-md border-thin border-accented bg-default" /><span class="rounded-lg border-thin" />',
    ),
    passes(
      "a card that already reads the variables passes, in every spelling; a rule that wanted one spelling reports the others",
      `<div class="${CARD_MARKS} ${RADIUS} ${WIDTH}" /><div class="dms-card rounded-[var(--dms-radius-card)] border-[length:var(--dms-card-border-width)]" /><div class="dms-card rounded-[calc(var(--dms-radius-card)-2px)] border-[calc(var(--dms-card-border-width)*1.5)]" />`,
    ),
    passes(
      "a string that marks a card and a control by the surface alone is a control on the card surface, as the active item of a segmented control; a rule that took the card surface for a card reports it",
      `<div class="bg-(--dms-surface-card) ring-accented rounded-md border-thin" />`,
    ),
    passes(
      "a pill on the card surface is a button or a chip; a rule that took every card surface for a card reports it",
      '<button class="bg-(--dms-surface-card) rounded-pill border-thin" /><button class="bg-(--dms-surface-card) rounded-full border-thin" />',
    ),
    passes(
      "a side or a corner is a card joined to a neighbour, and none, a pill and a full radius are no step; a rule that read every rounded class reports them",
      `<div class="dms-card rounded-t-lg rounded-bl-none rounded-s-md rounded-none rounded-pill rounded-full rounded-[inherit]" />`,
    ),
    passes(
      "a side width is a divider, a zero is no border and a colour, a style or a hinted colour is no width; a rule that read every border class reports them",
      `<div class="dms-card border-b-thin border-s-thin border-x-2 border-t border-0 border-dashed border-default border-primary/35 border-(--ui-border-accented) border-[#fff] border-[color:var(--x)] border-[var(--x)]" />`,
    ),
    passes(
      "a conditional mark is no mark; a rule that read the mark under a variant reports the card",
      '<div class="hover:dms-card md:bg-(--dms-surface-card) rounded-lg border-thin" />',
    ),
    {
      name: "a radius class in a plain string is no class; a reader that took every string for classes reports the message",
      filename: "view.ts",
      code: 'export const message = "bg-(--dms-surface-card) rounded-lg";\nconsole.log("dms-card border-thin");',
    },
    {
      name: "an e-mail file reports nothing, because a mail client reads no variable",
      filename: EMAIL_FILE,
      code: `<template><p class="dms-card rounded-lg border-thin" /></template>`,
    },
    passes(
      "a word an expression cuts is no class: the mark and the class both need to be whole words",
      '<div :class="`bg-(--dms-surface-card) rounded-${size} border-${width}`" />',
    ),
  ],
  invalid: [
    fixed(
      "every step and arbitrary radius is the card's radius, whatever the mark; a fix that kept xl and the arbitrary values leaves the corners fixed",
      `<div class="${CARD_MARKS} rounded rounded-xs rounded-sm rounded-md rounded-lg rounded-xl rounded-2xl rounded-3xl rounded-4xl rounded-[10px] rounded-(--radius-lg)" />`,
      [
        radius("rounded"),
        radius("rounded-xs"),
        radius("rounded-sm"),
        radius("rounded-md"),
        radius("rounded-lg"),
        radius("rounded-xl"),
        radius("rounded-2xl"),
        radius("rounded-3xl"),
        radius("rounded-4xl"),
        radius("rounded-[10px]"),
        radius("rounded-(--radius-lg)"),
      ],
      `<div class="${CARD_MARKS} ${Array(11).fill(RADIUS).join(" ")}" />`,
    ),
    fixed(
      "every all-sides width is the card's border width; a fix that kept thick and the arbitrary lengths leaves the line fixed",
      `<div class="${CARD_MARKS} border border-thin border-thick border-2 border-[3px] border-[length:var(--x)] border-(length:--other) border-[calc(var(--border-width-thin)*1.5)]" />`,
      [
        width("border"),
        width("border-thin"),
        width("border-thick"),
        width("border-2"),
        width("border-[3px]"),
        width("border-[length:var(--x)]"),
        width("border-(length:--other)"),
        width("border-[calc(var(--border-width-thin)*1.5)]"),
      ],
      `<div class="${CARD_MARKS} ${Array(8).fill(WIDTH).join(" ")}" />`,
    ),
    fixed(
      "dms-card, the card radius and the card surface each mark a card; a rule that read one mark misses the others",
      `<div class="dms-card rounded-lg" /><div class="rounded-(--dms-radius-card) border-thin" /><div class="bg-(--dms-surface-card) rounded-md" />`,
      [radius("rounded-lg"), width("border-thin"), radius("rounded-md")],
      `<div class="dms-card ${RADIUS}" /><div class="${RADIUS} ${WIDTH}" /><div class="bg-(--dms-surface-card) ${RADIUS}" />`,
    ),
    fixed(
      "a class that reads the card's variable marks a card beside a control mark; a rule that dropped every string with a control mark misses the widget dock card",
      `<div class="rounded-[var(--dms-radius-card)] border-accented border-thin" /><div class="border-(length:--dms-card-border-width) border-accented rounded-md" />`,
      [width("border-thin"), radius("rounded-md")],
      `<div class="rounded-[var(--dms-radius-card)] border-accented ${WIDTH}" /><div class="border-(length:--dms-card-border-width) border-accented ${RADIUS}" />`,
    ),
    fixed(
      "a variant prefix and an important mark stay on the fixed class; a fix that wrote the bare class drops the hover and the bang",
      `<div class="dms-card hover:rounded-md md:border-thick !rounded-lg border-thin!" />`,
      [
        radius("hover:rounded-md", "hover:"),
        width("md:border-thick", "md:"),
        radius("!rounded-lg", "!"),
        width("border-thin!", "", "!"),
      ],
      `<div class="dms-card hover:${RADIUS} md:${WIDTH} !${RADIUS} ${WIDTH}!" />`,
    ),
    fixed(
      "an important mark still marks the string; a mark reader that took the bang for another class misses the card",
      '<div class="!dms-card rounded-lg" />',
      [radius("rounded-lg")],
      `<div class="!dms-card ${RADIUS}" />`,
    ),
    fixed(
      "a fixed radius and a fixed width of one string are each reported on their class",
      '<div class="dms-card rounded-lg border-thin shadow-(--dms-card-shadow)" />',
      [radius("rounded-lg"), width("border-thin")],
      `<div class="dms-card ${RADIUS} ${WIDTH} shadow-(--dms-card-shadow)" />`,
    ),
    fixed(
      "a :class binding is a class position, and each string of an array is read alone",
      "<div :class=\"['dms-card', 'rounded-lg']\" /><div :class=\"'dms-card border-thin'\" />",
      [width("border-thin")],
      `<div :class="['dms-card', 'rounded-lg']" /><div :class="'dms-card ${WIDTH}'" />`,
    ),
    fixedFile(
      "a tv() slot string is a class position; a rule that read only templates misses it",
      'export const panel = tv({ slots: { base: "bg-(--dms-surface-card) rounded-lg", chip: "rounded-md border-thin" } });',
      [radius("rounded-lg")],
      `export const panel = tv({ slots: { base: "bg-(--dms-surface-card) ${RADIUS}", chip: "rounded-md border-thin" } });`,
      "panel.ts",
    ),
  ],
});

vue.run("no-fixed-card-frame in a declaration", rule, {
  valid: [
    passes(
      "a radius and a border in a block with no mark pass; a rule that reported every border-radius reports them",
      '<p style="background: var(--ui-bg); border-radius: var(--radius-md); border: 1px solid red" />',
    ),
    passes(
      "a card that reads the variables passes, and so do a zero, a pill and a keyword",
      '<p style="background: var(--dms-surface-card); border-radius: var(--dms-radius-card); border: var(--dms-card-border-width) solid var(--ui-border)" /><p style="background: var(--dms-surface-card); border-radius: 0; border: 0" /><p style="background: var(--dms-surface-card); border-radius: inherit; border: none" />',
    ),
    passes(
      "a pill on the card surface is a button; a rule that took every card surface for a card reports its border",
      '<p style="background: var(--dms-surface-card); border-radius: var(--radius-pill); border: 1px solid var(--ui-border)" />',
    ),
    passes(
      "a control on the card surface passes; a rule that took the card surface alone for a card reports it",
      '<p style="background: var(--dms-surface-card); border: 1px solid var(--ui-border-accented); border-radius: var(--radius-md)" />',
    ),
    passes(
      "a corner list, a side width and a side border are not the whole frame; a rule that read every border property reports them",
      '<p style="background: var(--dms-surface-card); border-radius: 4px 4px 0 0; border-width: 1px 0; border-top: 1px solid red; border-bottom-width: 2px; border-top-left-radius: 8px" />',
    ),
    {
      name: "a mark in another rule block does not mark this one; a rule that grouped the whole <style> reports the second rule",
      filename: "Card.vue",
      code: "<template><p /></template>\n<style>\n.a { background: var(--dms-surface-card) }\n.b { border-radius: 8px }\n</style>\n",
    },
    mail(
      "an e-mail file keeps its concrete frame",
      "background: var(--dms-surface-card); border-radius: 8px; border: 1px solid red",
    ),
    passes(
      "a CSS-wide keyword is no radius, in any case; a rule that knows some of them has its fix overwrite the others",
      '<div class="bg-(--dms-surface-card) border-default rounded-[revert-layer]" style="background: var(--dms-surface-card); border-radius: revert-layer; border-radius: INHERIT" />',
    ),
  ],
  invalid: [
    fixed(
      "the radius of a card surface is the card variable; a rule that read only classes misses it",
      '<p style="background: var(--dms-surface-card); border-radius: var(--radius-md)" /><p style="background-color: var(--dms-surface-card); border-radius: 12px !important" />',
      [
        fix(
          "var(--dms-radius-card)",
          "border-radius: var(--radius-md)",
          RADIUS_REASON,
        ),
        fix(
          "var(--dms-radius-card)",
          "border-radius: 12px !important",
          RADIUS_REASON,
        ),
      ],
      '<p style="background: var(--dms-surface-card); border-radius: var(--dms-radius-card)" /><p style="background-color: var(--dms-surface-card); border-radius: var(--dms-radius-card) !important" />',
    ),
    fixed(
      "only the width of a border shorthand is the card variable; a fix that replaced the whole value drops the style and the colour",
      '<p style="background: var(--dms-surface-card); border: var(--border-width-thin) solid var(--ui-border)" /><p style="background: var(--dms-surface-card); border: 2px dashed red" /><p style="background: var(--dms-surface-card); border: thin solid red" /><p style="background: var(--dms-surface-card); border: solid red calc(var(--border-width-thin) * 2)" />',
      [
        fix(
          "var(--dms-card-border-width)",
          "border: var(--border-width-thin) solid var(--ui-border)",
          WIDTH_REASON,
        ),
        fix(
          "var(--dms-card-border-width)",
          "border: 2px dashed red",
          WIDTH_REASON,
        ),
        fix(
          "var(--dms-card-border-width)",
          "border: thin solid red",
          WIDTH_REASON,
        ),
        fix(
          "var(--dms-card-border-width)",
          "border: solid red calc(var(--border-width-thin) * 2)",
          WIDTH_REASON,
        ),
      ],
      '<p style="background: var(--dms-surface-card); border: var(--dms-card-border-width) solid var(--ui-border)" /><p style="background: var(--dms-surface-card); border: var(--dms-card-border-width) dashed red" /><p style="background: var(--dms-surface-card); border: var(--dms-card-border-width) solid red" /><p style="background: var(--dms-surface-card); border: solid red var(--dms-card-border-width)" />',
    ),
    fixed(
      "border-width of one value is the card variable; a rule that read only the shorthand misses it",
      '<p style="background: var(--dms-surface-card); border-width: 2px" />',
      [fix("var(--dms-card-border-width)", "border-width: 2px", WIDTH_REASON)],
      '<p style="background: var(--dms-surface-card); border-width: var(--dms-card-border-width)" />',
    ),
    fixed(
      "a declaration that reads a card variable marks the block as a card; a rule that marked by the surface alone misses a card with another background",
      '<p style="border-radius: var(--dms-radius-card); border: 1px solid red" /><p style="border: var(--dms-card-border-width) solid red; border-radius: 6px" />',
      [
        fix(
          "var(--dms-card-border-width)",
          "border: 1px solid red",
          WIDTH_REASON,
        ),
        fix("var(--dms-radius-card)", "border-radius: 6px", RADIUS_REASON),
      ],
      '<p style="border-radius: var(--dms-radius-card); border: var(--dms-card-border-width) solid red" /><p style="border: var(--dms-card-border-width) solid red; border-radius: var(--dms-radius-card)" />',
    ),
    fixedFile(
      "a <style> block is read per rule block; a rule that grouped the whole block fixes the other rule too",
      "<template><p /></template>\n<style>\n.a { background: var(--dms-surface-card); border-radius: 8px }\n.b { border-radius: 8px }\n</style>\n",
      [fix("var(--dms-radius-card)", "border-radius: 8px", RADIUS_REASON)],
      "<template><p /></template>\n<style>\n.a { background: var(--dms-surface-card); border-radius: var(--dms-radius-card) }\n.b { border-radius: 8px }\n</style>\n",
      "Card.vue",
    ),
    fixedFile(
      "an @apply of a mark and a fixed radius in a <style> block is read as one string",
      "<template><p /></template>\n<style>\n.a { @apply dms-card rounded-lg; }\n</style>\n",
      [radius("rounded-lg")],
      `<template><p /></template>\n<style>\n.a { @apply dms-card ${RADIUS}; }\n</style>\n`,
      "Card.vue",
    ),
  ],
});

css.run("no-fixed-card-frame in a stylesheet", rule, {
  valid: [
    {
      name: "a card frame that reads the variables, as .dms-card does, passes",
      filename: "main.css",
      code: ".dms-card { background-color: var(--dms-surface-card); border: var(--dms-card-border-width) solid var(--ui-border); border-radius: var(--dms-radius-card); }\n",
    },
    {
      name: "an @apply of a radius and a mark in two rules passes",
      filename: "main.css",
      code: ".a { @apply dms-card; }\n.b { @apply rounded-lg; }\n",
    },
    {
      name: "a control beside a card in the sheet keeps its frame; a rule that read the whole sheet as one block reports it",
      filename: "main.css",
      code: ".a { background: var(--dms-surface-card); }\n.b { border: 1px solid var(--ui-border); border-radius: var(--radius-md); }\n",
    },
  ],
  invalid: [
    fixedFile(
      "a declaration and an @apply are fixed in place, each against its own rule block",
      ".a { background: var(--dms-surface-card); border: var(--border-width-thin) solid var(--ui-border); border-radius: var(--radius-md); }\n.b { @apply dms-card rounded-lg border-thin; }\n.c { border-radius: var(--radius-md); }\n",
      [
        fix(
          "var(--dms-card-border-width)",
          "border: var(--border-width-thin) solid var(--ui-border)",
          WIDTH_REASON,
        ),
        fix(
          "var(--dms-radius-card)",
          "border-radius: var(--radius-md)",
          RADIUS_REASON,
        ),
        radius("rounded-lg"),
        width("border-thin"),
      ],
      `.a { background: var(--dms-surface-card); border: var(--dms-card-border-width) solid var(--ui-border); border-radius: var(--dms-radius-card); }\n.b { @apply dms-card ${RADIUS} ${WIDTH}; }\n.c { border-radius: var(--radius-md); }\n`,
      "main.css",
    ),
    fixedFile(
      "a border that reads the card's width beside a fixed one is one finding; a reader that measures the declaration alone and again with its rule block reports it twice",
      ".a { border: 1px solid var(--dms-card-border-width); }\n",
      [
        fix(
          "var(--dms-card-border-width)",
          "border: 1px solid var(--dms-card-border-width)",
          WIDTH_REASON,
        ),
      ],
      ".a { border: var(--dms-card-border-width) solid var(--dms-card-border-width); }\n",
      "main.css",
    ),
  ],
});

typescript.run("no-fixed-card-frame in a script", rule, {
  valid: [
    {
      name: "a style object with a radius and no mark passes",
      filename: "style.ts",
      code: "export const style = { borderRadius: 'var(--radius-md)' };",
    },
  ],
  invalid: [
    {
      name: "a class-named constant is read; a rule that read no script string misses it",
      filename: "view.ts",
      code: 'export const CARD_CLASS = "dms-card rounded-lg border-thin";',
      errors: [
        { message: radius("rounded-lg") },
        { message: width("border-thin") },
      ],
      output: `export const CARD_CLASS = "dms-card ${RADIUS} ${WIDTH}";`,
    },
  ],
});

const borderWidth = dms.rules["no-raw-border-width"];

vue.run("no-raw-border-width beside the card variable", borderWidth, {
  valid: [
    passes(
      "a border width that reads the card variable is no raw width; a rule that took the length hint for a literal reports it",
      `<div class="${WIDTH} border-[length:var(--dms-card-border-width)]" /><p style="border: var(--dms-card-border-width) solid red" />`,
    ),
  ],
  invalid: [],
});

css.run(
  "no-raw-border-width in a stylesheet beside the card variable",
  borderWidth,
  {
    valid: [
      {
        name: "the card variable is no raw width in a stylesheet",
        filename: "main.css",
        code: ".a { border-width: var(--dms-card-border-width); }\n",
      },
    ],
    invalid: [],
  },
);

vue.run("a full or a zero radius written as a value is no card radius", rule, {
  valid: [
    passes(
      "a chip on the card surface with a full radius; a check that reads only rounded-full as a pill rounds it like a card",
      '<UButton class="bg-(--dms-surface-card) px-3 rounded-[9999px]" />',
    ),
    passes(
      "a card with a zero or a full radius; a check that takes every bracket for a fixed radius rounds it like a card",
      '<div class="dms-card rounded-[0px]" /><div class="dms-card rounded-[0]" /><div class="dms-card rounded-[9999px]" />',
    ),
  ],
  invalid: [
    {
      name: "another value on a card still fails; a check that passes every bracket misses it",
      filename: "Card.vue",
      code: '<template><div class="dms-card rounded-[12px]" /></template>',
      output: `<template><div class="dms-card ${RADIUS}" /></template>`,
      errors: [{ message: radius("rounded-[12px]") }],
    },
  ],
});
