import { RuleTester } from "eslint";
import dms from "../src/index.mjs";
import { fixed, fixedFile } from "./helpers/fixes.mjs";
import { EMAIL_FILE, mail } from "./helpers/email.mjs";
import { fails, passes, typescript, vue } from "./helpers.mjs";

const rule = dms.rules["no-fixed-surface-shadow"];
const css = new RuleTester({ plugins: { dms }, language: "dms/css" });
const CARD = "shadow-(--dms-card-shadow)";
const CONTROL = "shadow-(--dms-control-shadow)";
const TILE = "shadow-(--dms-control-shadow-tile)";
const POP = "shadow-(--dms-shadow-pop)";
const CARD_MARKS = "bg-(--dms-surface-card) rounded-(--dms-radius-card)";
const CONTROL_MARKS = "bg-(--dms-bg-field) border-accented";

/**
 * @param {string} replacement
 * @param {string} token
 * @param {"card" | "control"} surface
 * @returns {string} The message of a fixed shadow that has a fix.
 */
const fix = (replacement, token, surface) =>
  `Use ${replacement} instead of '${token}': a ${surface} takes the shadow of its surface atom, which the design themes.`;

/**
 * @param {string[]} choices
 * @param {string} token
 * @param {string} reason
 * @returns {string} The message of a fixed shadow that has no fix.
 */
const choose = (choices, token, reason) =>
  `Use ${choices.length > 1 ? `${choices.slice(0, -1).join(", ")} or ${choices.at(-1)}` : choices[0]} instead of '${token}': ${reason}.`;

const CONTROL_REST =
  "a control takes the shadow of its surface atom, the active tile of a switch or a tab the tile shadow";
const CONTROL_ELEVATED =
  "an elevation step ignores the design: a control takes the shadow of its surface atom, a surface that floats the pop shadow";
const CARD_ELEVATED =
  "an elevation step ignores the design: a card takes the shadow of its surface atom, a surface that floats the pop shadow";
const BOTH =
  "this string marks a card and a control: split them, each takes the shadow of its own surface";

vue.run("no-fixed-surface-shadow in a class", rule, {
  valid: [
    passes(
      "a popover with no mark keeps its elevation; a rule that reported every shadow step reports it",
      '<div class="bg-default shadow-lg ring ring-default" />',
    ),
    passes(
      "shadow-none on a card passes; a rule that reported every shadow class on a card reports it",
      `<div class="${CARD_MARKS} shadow-none" />`,
    ),
    passes(
      "a conditional mark is no mark; a rule that read the mark under a variant reports the shadow",
      '<div class="hover:border-accented shadow-sm md:bg-(--dms-bg-field) shadow-xs" />',
    ),
    passes(
      "a mark with a variant does not make an unconditional shadow wrong",
      '<div class="dark:dms-card shadow-md" />',
    ),
    passes(
      "the themed classes, halos, glows and edges are no fixed step; a rule that matched every shadow-* class reports them",
      `<div class="${CARD_MARKS} ${CARD} ${CONTROL} ${TILE} ${POP} shadow-(--dms-shadow-modal) shadow-(--dms-shadow-cmdk) shadow-halo shadow-halo-lg shadow-glow shadow-edge shadow-edge-end" />`,
    ),
    passes(
      "inset, drop and text shadows and a shadow colour are no step; a rule that matched the shadow word reports them",
      `<div class="${CARD_MARKS} inset-shadow-sm drop-shadow-md text-shadow-sm shadow-black/5 shadow-primary" />`,
    ),
    passes(
      "a card whose shadow is already themed passes whatever its other classes",
      `<div class="${CARD_MARKS} ${CARD} hover:${CARD}" />`,
    ),
    {
      name: "a shadow class in a plain string is no class; a reader that took every string for classes reports the message",
      filename: "view.ts",
      code: 'export const message = "bg-(--dms-bg-field) shadow-sm";\nconsole.log("bg-(--dms-surface-card) shadow-xs");',
    },
    {
      name: "an e-mail file reports nothing, because a mail client reads no variable",
      filename: EMAIL_FILE,
      code: `<template><p class="${CARD_MARKS} shadow-xs" /></template>`,
    },
    passes(
      "a word an expression cuts is no class: the mark and the step both need to be whole words",
      '<div :class="`bg-(--dms-bg-field) shadow-${size}`" />',
    ),
  ],
  invalid: [
    fixed(
      "a card's resting steps are the card shadow; a fix that kept xs and sm only leaves 2xs and the plain step",
      `<div class="${CARD_MARKS} shadow-2xs" /><div class="dms-card shadow-xs" /><div class="bg-(--dms-surface-card) shadow-sm" /><div class="dms-card shadow" /><div class="dms-card shadow-(--dms-shadow-card)" />`,
      [
        fix(CARD, "shadow-2xs", "card"),
        fix(CARD, "shadow-xs", "card"),
        fix(CARD, "shadow-sm", "card"),
        fix(CARD, "shadow", "card"),
        fix(CARD, "shadow-(--dms-shadow-card)", "card"),
      ],
      `<div class="${CARD_MARKS} ${CARD}" /><div class="dms-card ${CARD}" /><div class="bg-(--dms-surface-card) ${CARD}" /><div class="dms-card ${CARD}" /><div class="dms-card ${CARD}" />`,
    ),
    fixed(
      "a control's xs is the control shadow, in both spellings, whatever mark it carries; a fix that skipped a mark leaves it",
      `<input class="bg-(--dms-bg-field) shadow-xs" /><input class="border-accented shadow-(--shadow-xs)" /><input class="ring-accented shadow-xs" /><input class="ring-(--ui-border-accented) shadow-xs" /><input class="border-(--ui-border-accented) shadow-xs" />`,
      [
        fix(CONTROL, "shadow-xs", "control"),
        fix(CONTROL, "shadow-(--shadow-xs)", "control"),
        fix(CONTROL, "shadow-xs", "control"),
        fix(CONTROL, "shadow-xs", "control"),
        fix(CONTROL, "shadow-xs", "control"),
      ],
      `<input class="bg-(--dms-bg-field) ${CONTROL}" /><input class="border-accented ${CONTROL}" /><input class="ring-accented ${CONTROL}" /><input class="ring-(--ui-border-accented) ${CONTROL}" /><input class="border-(--ui-border-accented) ${CONTROL}" />`,
    ),
    fixed(
      "a variant prefix and an important mark stay on the fixed class; a fix that wrote the bare class drops the hover and the bang",
      `<div class="${CARD_MARKS} hover:shadow-xs md:shadow-sm !shadow-xs shadow-xs!" />`,
      [
        fix(`hover:${CARD}`, "hover:shadow-xs", "card"),
        fix(`md:${CARD}`, "md:shadow-sm", "card"),
        fix(`!${CARD}`, "!shadow-xs", "card"),
        fix(`${CARD}!`, "shadow-xs!", "card"),
      ],
      `<div class="${CARD_MARKS} hover:${CARD} md:${CARD} !${CARD} ${CARD}!" />`,
    ),
    fixed(
      "an important mark still marks the string; a mark reader that took the bang for another class misses the card",
      '<div class="!dms-card shadow-xs" />',
      [fix(CARD, "shadow-xs", "card")],
      `<div class="!dms-card ${CARD}" />`,
    ),
    fixed(
      "a control's sm, 2xs and plain step have no fix and name the control and the tile; a fix that wrote the control shadow moves the active tile",
      `<button class="${CONTROL_MARKS} shadow-sm" /><button class="${CONTROL_MARKS} shadow-2xs" /><button class="${CONTROL_MARKS} shadow" />`,
      [
        choose([CONTROL, TILE], "shadow-sm", CONTROL_REST),
        choose([CONTROL, TILE], "shadow-2xs", CONTROL_REST),
        choose([CONTROL, TILE], "shadow", CONTROL_REST),
      ],
      null,
    ),
    fixed(
      "an elevation step on a control has no fix and names the control shadow and the pop shadow; a fix that wrote the control shadow flattens a surface that floats",
      `<button class="${CONTROL_MARKS} shadow-md hover:shadow-lg shadow-xl shadow-2xl" />`,
      [
        choose([CONTROL, POP], "shadow-md", CONTROL_ELEVATED),
        choose(
          [`hover:${CONTROL}`, `hover:${POP}`],
          "hover:shadow-lg",
          CONTROL_ELEVATED,
        ),
        choose([CONTROL, POP], "shadow-xl", CONTROL_ELEVATED),
        choose([CONTROL, POP], "shadow-2xl", CONTROL_ELEVATED),
      ],
      null,
    ),
    fixed(
      "an elevation step on a card has no fix and names the card shadow and the pop shadow; a fix that wrote the card shadow flattens a surface that floats",
      `<div class="${CARD_MARKS} shadow-md shadow-(--shadow-lg)" />`,
      [
        choose([CARD, POP], "shadow-md", CARD_ELEVATED),
        choose([CARD, POP], "shadow-(--shadow-lg)", CARD_ELEVATED),
      ],
      null,
    ),
    fixed(
      "a string that marks a card and a control has no fix and names both; a rule that took the card for the whole string wrote the card shadow on a field",
      `<div class="${CARD_MARKS} ${CONTROL_MARKS} shadow-xs" />`,
      [choose([CARD, CONTROL], "shadow-xs", BOTH)],
      null,
    ),
    fixed(
      "each fixed shadow of one string is reported on its own class",
      `<div class="dms-card shadow-xs shadow-sm" />`,
      [fix(CARD, "shadow-xs", "card"), fix(CARD, "shadow-sm", "card")],
      `<div class="dms-card ${CARD} ${CARD}" />`,
    ),
    fixed(
      "a :class binding is a class position",
      "<div :class=\"['dms-card', 'shadow-xs']\" /><div :class=\"'dms-card shadow-xs'\" />",
      [fix(CARD, "shadow-xs", "card")],
      `<div :class="['dms-card', 'shadow-xs']" /><div :class="'dms-card ${CARD}'" />`,
    ),
    fixedFile(
      "a tv() slot string is a class position; a rule that read only templates misses it",
      'export const panel = tv({ slots: { base: "bg-(--dms-surface-card) shadow-xs", pop: "bg-default shadow-lg" } });',
      [fix(CARD, "shadow-xs", "card")],
      `export const panel = tv({ slots: { base: "bg-(--dms-surface-card) ${CARD}", pop: "bg-default shadow-lg" } });`,
      "panel.ts",
    ),
  ],
});

vue.run("no-fixed-surface-shadow in a declaration", rule, {
  valid: [
    passes(
      "a box-shadow in a block with no mark passes; a rule that reported every var(--shadow-*) reports it",
      '<p style="background: var(--ui-bg); box-shadow: var(--shadow-md)" />',
    ),
    passes(
      "the themed shadows and none pass on a card",
      '<p style="background: var(--dms-surface-card); box-shadow: var(--dms-card-shadow)" /><p style="background: var(--dms-surface-card); box-shadow: none" />',
    ),
    {
      name: "a mark in another rule block does not mark this one; a rule that grouped the whole <style> reports the second rule",
      filename: "Card.vue",
      code: "<template><p /></template>\n<style>\n.a { background: var(--dms-surface-card) }\n.b { box-shadow: var(--shadow-xs) }\n</style>\n",
    },
    {
      name: "a mark of an enclosing rule does not mark a nested one",
      filename: "Card.vue",
      code: "<template><p /></template>\n<style>\n.a { background: var(--dms-surface-card); .b { box-shadow: var(--shadow-xs) } }\n</style>\n",
    },
    {
      name: "an e-mail file keeps its concrete shadow",
      ...mail(
        "",
        "background: var(--dms-surface-card); box-shadow: var(--shadow-xs)",
      ),
    },
  ],
  invalid: [
    fixed(
      "a box-shadow of a resting step next to the card surface is the card variable; a rule that read only classes misses it",
      '<p style="background: var(--dms-surface-card); box-shadow: var(--shadow-xs)" /><p style="background-color: var(--dms-surface-card); box-shadow: var(--dms-shadow-card)" /><p style="box-shadow: var(--shadow); background: var(--dms-surface-card)" />',
      [
        fix("var(--dms-card-shadow)", "box-shadow: var(--shadow-xs)", "card"),
        fix(
          "var(--dms-card-shadow)",
          "box-shadow: var(--dms-shadow-card)",
          "card",
        ),
        fix("var(--dms-card-shadow)", "box-shadow: var(--shadow)", "card"),
      ],
      '<p style="background: var(--dms-surface-card); box-shadow: var(--dms-card-shadow)" /><p style="background-color: var(--dms-surface-card); box-shadow: var(--dms-card-shadow)" /><p style="box-shadow: var(--dms-card-shadow); background: var(--dms-surface-card)" />',
    ),
    fixed(
      "a field background or an accented border marks a control, and xs is the control variable; an !important stays",
      '<p style="background: var(--dms-bg-field); box-shadow: var(--shadow-xs)" /><p style="border: 1px solid var(--ui-border-accented); box-shadow: var(--shadow-xs) !important" /><p style="border-color: var(--ui-border-accented); box-shadow: var(--shadow-xs)" />',
      [
        fix(
          "var(--dms-control-shadow)",
          "box-shadow: var(--shadow-xs)",
          "control",
        ),
        fix(
          "var(--dms-control-shadow)",
          "box-shadow: var(--shadow-xs) !important",
          "control",
        ),
        fix(
          "var(--dms-control-shadow)",
          "box-shadow: var(--shadow-xs)",
          "control",
        ),
      ],
      '<p style="background: var(--dms-bg-field); box-shadow: var(--dms-control-shadow)" /><p style="border: 1px solid var(--ui-border-accented); box-shadow: var(--dms-control-shadow) !important" /><p style="border-color: var(--ui-border-accented); box-shadow: var(--dms-control-shadow)" />',
    ),
    fixed(
      "a control's sm and an elevation step have no fix and name the variables",
      '<p style="background: var(--dms-bg-field); box-shadow: var(--shadow-sm)" /><p style="background: var(--dms-bg-field); box-shadow: var(--shadow-lg)" />',
      [
        choose(
          ["var(--dms-control-shadow)", "var(--dms-control-shadow-tile)"],
          "box-shadow: var(--shadow-sm)",
          CONTROL_REST,
        ),
        choose(
          ["var(--dms-control-shadow)", "var(--dms-shadow-pop)"],
          "box-shadow: var(--shadow-lg)",
          CONTROL_ELEVATED,
        ),
      ],
      null,
    ),
    fixedFile(
      "a <style> block is read per rule block; a rule that grouped the whole block fixes the other rule too",
      "<template><p /></template>\n<style>\n.a { background: var(--dms-surface-card); box-shadow: var(--shadow-xs) }\n.b { box-shadow: var(--shadow-xs) }\n</style>\n",
      [fix("var(--dms-card-shadow)", "box-shadow: var(--shadow-xs)", "card")],
      "<template><p /></template>\n<style>\n.a { background: var(--dms-surface-card); box-shadow: var(--dms-card-shadow) }\n.b { box-shadow: var(--shadow-xs) }\n</style>\n",
      "Card.vue",
    ),
    fixedFile(
      "a nested rule reads its own block; a rule that read the nested declarations as the parent's misses the inner shadow",
      "<template><p /></template>\n<style>\n.a { .b { background: var(--dms-surface-card); box-shadow: var(--shadow-xs) } }\n</style>\n",
      [fix("var(--dms-card-shadow)", "box-shadow: var(--shadow-xs)", "card")],
      "<template><p /></template>\n<style>\n.a { .b { background: var(--dms-surface-card); box-shadow: var(--dms-card-shadow) } }\n</style>\n",
      "Card.vue",
    ),
    fixedFile(
      "an @apply of a mark and a step in a <style> block is read as one string",
      "<template><p /></template>\n<style>\n.a { @apply dms-card shadow-xs; }\n</style>\n",
      [fix(CARD, "shadow-xs", "card")],
      `<template><p /></template>\n<style>\n.a { @apply dms-card ${CARD}; }\n</style>\n`,
      "Card.vue",
    ),
  ],
});

css.run("no-fixed-surface-shadow in a stylesheet", rule, {
  valid: [
    {
      name: "a box-shadow beside no mark passes",
      filename: "main.css",
      code: ".a { box-shadow: var(--shadow-xs); }\n.b { background: var(--dms-surface-card); }\n",
    },
    {
      name: "an @apply of a step and a mark in two rules passes",
      filename: "main.css",
      code: ".a { @apply dms-card; }\n.b { @apply shadow-xs; }\n",
    },
  ],
  invalid: [
    fixedFile(
      "a declaration and an @apply are fixed in place, each against its own rule block",
      ".a { background: var(--dms-surface-card); box-shadow: var(--shadow-sm); }\n.b { @apply bg-(--dms-bg-field) shadow-xs; }\n.c { box-shadow: var(--shadow-sm); }\n",
      [
        fix("var(--dms-card-shadow)", "box-shadow: var(--shadow-sm)", "card"),
        fix(CONTROL, "shadow-xs", "control"),
      ],
      `.a { background: var(--dms-surface-card); box-shadow: var(--dms-card-shadow); }\n.b { @apply bg-(--dms-bg-field) ${CONTROL}; }\n.c { box-shadow: var(--shadow-sm); }\n`,
      "main.css",
    ),
  ],
});

typescript.run("no-fixed-surface-shadow in a script", rule, {
  valid: [
    {
      name: "a style object with a shadow and no mark passes",
      filename: "style.ts",
      code: "export const style = { boxShadow: 'var(--shadow-xs)' };",
    },
  ],
  invalid: [
    {
      name: "a class-named constant is read; a rule that read no script string misses it",
      filename: "view.ts",
      code: 'export const CARD_CLASS = "dms-card shadow-xs";',
      errors: [{ message: fix(CARD, "shadow-xs", "card") }],
      output: `export const CARD_CLASS = "dms-card ${CARD}";`,
    },
  ],
});

vue.run("no-fixed-surface-shadow reaches a plain card of a template", rule, {
  valid: [],
  invalid: [
    fails(
      "a conditional shadow of a card is still a fixed step",
      `<div class="dms-card hover:shadow-md" />`,
      [
        choose(
          [`hover:${CARD}`, `hover:${POP}`],
          "hover:shadow-md",
          CARD_ELEVATED,
        ),
      ],
    ),
  ],
});
