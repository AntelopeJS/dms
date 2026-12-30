import dms from "../src/index.mjs";
import { css, typescript, vue } from "./helpers.mjs";
import {
  active,
  background,
  compound,
  declared,
  fails,
  passes,
} from "./helpers/nav-style.mjs";

const rule = dms.rules["no-raw-nav-style"];

/** @param {string} classes */
const inMenu = (classes) =>
  `export default { navigationMenu: { slots: { link: "${classes}" } } };`;

typescript.run(
  "a color of the inactive items is no color of the active one",
  rule,
  {
    valid: [
      "not-data-active:hover:bg-elevated",
      "not-aria-[current=page]:text-muted",
      "[&:not(.router-link-active)]:text-muted",
      "data-[active=false]:text-muted",
      "hover:not-[.router-link-active]:text-muted",
    ].map((token) =>
      passes(
        `${token} passes; a check that looks for the name of the state anywhere in the variants reports it`,
        inMenu(token),
      ),
    ),
    invalid: [
      "not-disabled:data-active:text-muted",
      "[&:not(:hover)]:aria-[current=page]:text-muted",
      "data-[disabled=false]:data-[active=true]:text-muted",
    ].map((token) =>
      fails(
        `${token} fails; a check that skips a class with any negated variant misses it`,
        inMenu(token),
        [active(token)],
      ),
    ),
  },
);

typescript.run("a calculated length is no color", rule, {
  valid: [
    passes(
      "a calculated width and size pass in an active branch; a check that takes every bracket for a color reports them",
      compound(
        "navigationMenu",
        "border-[calc(var(--border-width-thin)*1.5)] text-[clamp(1rem,2vw,2rem)]",
      ),
    ),
  ],
  invalid: [
    fails(
      "a color function in a bracket still fails",
      compound("navigationMenu", "border-[color-mix(in_srgb,red,blue)]"),
      [active("border-[color-mix(in_srgb,red,blue)]")],
    ),
  ],
});

vue.run("the root slot of an element in a sidebar file", rule, {
  valid: [
    {
      name: "the root of a card in the sidebar passes; a check that takes every root of the file for the sidebar's reports it",
      filename: "AppSidebar.vue",
      code: `<template><UDashboardSidebar class="dms-sidebar"><UCard :ui="{ root: 'bg-elevated' }" /></UDashboardSidebar></template>`,
    },
  ],
  invalid: [
    {
      name: "the root of the sidebar itself fails; a check that reads no root in a template misses it",
      filename: "AppSidebar.vue",
      code: `<template><UDashboardSidebar :ui="{ root: 'bg-elevated' }" /></template>`,
      errors: [{ message: background("bg-elevated") }],
    },
  ],
});

vue.run("a comment of a style block declares nothing", rule, {
  valid: [
    {
      name: "a comment that names a variable passes in CSS and SCSS; a check that reads the text of the block reports it",
      filename: "Card.vue",
      code: '<style>\n/* --dms-sidebar-bg: set by the design */\n</style>\n<style lang="scss">\n// --dms-nav-active-bg: set by the design\n</style>',
    },
  ],
  invalid: [
    {
      name: "a declaration after a comment fails at its place; a check that drops the comment from the text shifts it",
      filename: "Card.vue",
      code: "<style>\n/* the design */ .a { --dms-sidebar-bg: red }\n</style>",
      errors: [
        {
          message: declared("--dms-sidebar-bg"),
          line: 2,
          column: 23,
          endColumn: 39,
        },
      ],
    },
  ],
});

const LAYOUT_MAIN =
  "packages/dms/frontend-vue/layers/dms-layout/app/assets/css/main.css";

css.run("enclosing selector of the layout stylesheet", rule, {
  valid: [
    {
      name: "a comma selector list that names .dms-sidebar passes",
      filename: LAYOUT_MAIN,
      code: ".other, .dms-sidebar { --dms-sidebar-bg: red; }\n",
    },
    {
      name: "a .dms-sidebar rule with comments around its selector passes",
      filename: LAYOUT_MAIN,
      code: "/* scope */ .dms-sidebar /* own */ { --dms-sidebar-bg: red; }\n",
    },
    {
      name: "a declaration in .dms-sidebar after a nested rule passes",
      filename: LAYOUT_MAIN,
      code: ".dms-sidebar {\n  .inner { color: red; }\n  --dms-sidebar-bg: red;\n}\n",
    },
  ],
  invalid: [
    {
      name: "a declaration inside a nested rule under .dms-sidebar fails",
      filename: LAYOUT_MAIN,
      code: ".dms-sidebar {\n  .inner { --dms-sidebar-bg: red; }\n}\n",
      errors: [{ message: declared("--dms-sidebar-bg") }],
    },
    {
      name: "a top-level declaration outside any rule fails",
      filename: LAYOUT_MAIN,
      code: "--dms-sidebar-bg: red;\n",
      errors: [{ message: declared("--dms-sidebar-bg") }],
    },
  ],
});
