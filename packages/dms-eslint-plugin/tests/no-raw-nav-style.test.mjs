import { RuleTester } from "eslint";
import dms from "../src/index.mjs";
import { typescript, vue } from "./helpers.mjs";

/**
 * @typedef {import("eslint").RuleTester.ValidTestCase} ValidCase
 * @typedef {import("eslint").RuleTester.InvalidTestCase} InvalidCase
 */

const rule = dms.rules["no-raw-nav-style"];
const css = new RuleTester({ plugins: { dms }, language: "dms/css" });

/**
 * @param {string} token
 * @returns {string} The message for a colour of the active item outside the nav variables.
 */
const active = (token) =>
  `'${token}' colours the active menu item outside its variables: read the nav's --dms-nav-active-bg, -bg-hover, -text and -border (--dms-nav-bar-active-* in the horizontal bar), which a design system's nav.active and the sidebar's scheme set.`;

/**
 * @param {string} token
 * @returns {string} The message for a background of the sidebar's own.
 */
const background = (token) =>
  `'${token}' sets the sidebar's own background: put the dms-sidebar class on it, which paints --dms-sidebar-bg, so a design system's dms.sidebar.bg sets it.`;

/**
 * @param {string} name
 * @returns {string} The message for a component that declares a variable of the design.
 */
const declared = (name) =>
  `'${name}' is a variable of the design system: a component never declares it. Set it with a token of the design (dms.sidebar.*, or components.sidebar and components.nav), so every design system draws it.`;

/**
 * @param {string} name
 * @param {string} code
 * @param {string} [filename]
 * @returns {ValidCase} A script that passes.
 */
const passes = (name, code, filename = "theme.ts") => ({
  name,
  filename,
  code,
});

/**
 * @param {string} name
 * @param {string} code
 * @param {string[]} messages
 * @param {string} [filename]
 * @returns {InvalidCase} A script that reports `messages`, in order.
 */
const fails = (name, code, messages, filename = "theme.ts") => ({
  name,
  filename,
  code,
  errors: messages.map((message) => ({ message })),
});

/**
 * @param {string} key The theme the compound variant belongs to.
 * @param {string} classes
 * @returns {string} A theme whose active compound variant draws `classes`.
 */
const compound = (key, classes) =>
  `export default { ${key}: { compoundVariants: [{ active: true, class: { link: "${classes}" } }] } };`;

const ACTIVE_STATE_VARIANTS = [
  "aria-[current=page]:bg-elevated",
  "aria-current:text-primary",
  "data-active:bg-primary/10",
  "data-[active]:text-highlighted",
  "data-[active=true]:ring-primary",
  "[&.router-link-active]:text-primary",
  "[&.router-link-exact-active]:bg-elevated",
  "hover:aria-[current=page]:border-primary",
];

const COLOUR_ROOTS = [
  "bg-primary",
  "text-primary",
  "border-primary",
  "ring-primary",
  "inset-ring-primary",
  "outline-primary",
  "divide-primary",
  "fill-primary",
  "stroke-primary",
  "shadow-primary",
  "before:bg-primary/10",
  "hover:before:bg-primary/15",
  "after:bg-primary",
];

typescript.run("no-raw-nav-style in a navigation theme", rule, {
  valid: [
    passes(
      "an active item that reads the nav variables of the page, of the sidebar and of the bar, with its font weight, its ring width and its underline geometry, passes; a rule that wants every class of the branch gone fails it",
      `export default { navigationMenu: { compoundVariants: [
        { orientation: "vertical", active: true, class: { link: "font-semibold text-(--dms-nav-active-text) before:bg-(--dms-nav-active-bg) before:inset-ring before:inset-ring-(--dms-nav-active-border) hover:before:bg-(--dms-nav-active-bg-hover)", linkLeadingIcon: "text-(--dms-sidebar-nav-active-text)" } },
        { orientation: "horizontal", active: true, class: { link: "text-(--dms-nav-bar-active-text) after:absolute after:h-0.5 after:bg-(--dms-nav-bar-active-underline)" } },
      ] } };`,
    ),
    passes(
      "the breadcrumb's aria-[current=page]:text-highlighted passes, since it is no menu of the sidebar; a rule that reads every active-state variant of a theme fails it",
      compound("breadcrumb", "aria-[current=page]:text-highlighted"),
      "app.config.ts",
    ),
    passes(
      "the stepper's group-data-[state=active]: passes, since its state is not the current page; a rule that matches any data-*active variant fails it",
      `const stepperTheme = { slots: { title: "group-data-[state=active]:text-highlighted" } };
       export default { navigationMenu: { slots: { link: "data-[state=active]:text-primary" } }, stepper: stepperTheme };`,
    ),
    passes(
      "the link theme's active branch passes, since ULink is no menu item; a rule that reads every variants.active.true fails it",
      `export const linkTheme = { variants: { active: { true: "text-primary font-semibold", false: "text-primary" } } };
       export const navigationTheme = { link: linkTheme };`,
      "navigation.ts",
    ),
    passes(
      "the command palette's active: true compound passes; a rule that reads every compound variant of an active item fails it",
      compound("commandPalette", "before:bg-primary/10 text-primary"),
      "app.config.ts",
    ),
    passes(
      "the inactive branch of the navigation menu keeps semantic colours: text-muted and hover:bg-elevated; a rule that reads every class of a navigation theme fails it",
      `export default { navigationMenu: { variants: { active: { false: { link: "text-muted hover:before:bg-elevated" } } }, compoundVariants: [{ active: false, class: { link: "hover:text-highlighted hover:before:bg-elevated" } }] } };`,
    ),
    passes(
      "the record sub-navigation's compound, a tab strip with variant: link, keeps its accent underline; a rule that reads every horizontal compound fails it",
      `export const NAVIGATION_MENU_HORIZONTAL_COMPOUNDS = [
        { orientation: "horizontal", variant: "link", active: true, class: { link: "font-semibold text-highlighted after:bg-primary", linkLeadingIcon: "text-primary" } },
      ];`,
    ),
    passes(
      "a tv() outside the navigation files has an active branch of its own; a rule that reads every tv() fails it",
      `const theme = tv({ variants: { active: { true: { link: "bg-primary/10 text-primary" } } } });`,
      "Tabs.vue",
    ),
    passes(
      "the sidebar's footer border and its root width keep semantic classes",
      `const dashboardSidebarTheme = { slots: { root: "min-w-15", footer: "lg:border-t-thin lg:border-default" } };`,
    ),
    passes(
      "text-sm, border-thin and ring-2 are no colours: an active branch that sizes the item passes; a rule that reads every text-*, border-* and ring-* utility fails it",
      compound(
        "navigationMenu",
        "text-sm border-thin ring-2 shadow-md border-b-thick",
      ),
    ),
    passes(
      "a variable that sizes or lengths, h-(--dms-sidebar-brand-height), is read, not declared",
      `const dashboardSidebarTheme = { slots: { header: "h-(--dms-sidebar-brand-height) bg-(--dms-sidebar-bg)" } };`,
    ),
    passes(
      "the scope of the sidebar reads var(--dms-sidebar-*) and declares the page's variables",
      `export const style = { "--ui-text-muted": "var(--dms-sidebar-text-muted)" };`,
    ),
  ],
  invalid: [
    fails(
      "a navigationMenu compound variant that tints its active item with before:bg-primary/10 and colours its text and icon with text-primary is reported once for each; a rule that stops at the first or reads only the key fails it",
      `export default { navigationMenu: { compoundVariants: [{ active: true, class: { link: "before:bg-primary/10 text-primary", linkLeadingIcon: "text-primary" } }] } };`,
      [
        active("before:bg-primary/10"),
        active("text-primary"),
        active("text-primary"),
      ],
      "app.config.ts",
    ),
    fails(
      "a NAVIGATION_MENU_* constant is read by the name it is declared by, so its active compound is reported with no key above it; a rule that reads keys only fails it",
      `export const NAVIGATION_MENU_BAR = [{ orientation: "horizontal", active: true, class: { link: "after:bg-primary" } }];`,
      [active("after:bg-primary")],
    ),
    fails(
      "the dashboardSidebar key and a dashboardSidebar… constant are read like the menu's; a rule that lists only navigationMenu fails it",
      `const dashboardSidebarTheme = { variants: { active: { true: { link: "text-primary" } } } };
       export default { dashboardSidebar: { variants: { active: { true: "bg-elevated" } } } };`,
      [active("text-primary"), active("bg-elevated")],
    ),
    fails(
      "variants.active.true of the navigationMenu is the active branch, whether a string or a slot record; a rule that reads compound variants only fails it",
      `export default { navigationMenu: { variants: { active: { true: { link: "text-primary" }, false: { link: "text-primary" } } } } };`,
      [active("text-primary")],
    ),
    fails(
      "a tv() of a file under components/navigation reads isActive.true as its active branch; a rule that wants the key to be active fails it",
      `const theme = tv({ variants: { isActive: { true: { link: "bg-(--ui-primary)" } } }, compoundVariants: [{ isActive: true, class: "bg-primary" }] });`,
      [active("bg-(--ui-primary)"), active("bg-primary")],
      "components/navigation/CollapsedMenuItem.vue",
    ),
    fails(
      "a tv() of a file named for the sidebar is read the same way",
      `const theme = tv({ variants: { active: { true: { link: "text-primary" } } } });`,
      [active("text-primary")],
      "MockupSidebarMenu.vue",
    ),
    fails(
      "an active branch colour that reads a variable that is not the nav's, such as before:bg-(--dms-accent-fill), is reported; a rule that lets any var() through fails it",
      compound(
        "navigationMenu",
        "before:bg-(--dms-accent-fill) text-(--ui-primary)",
      ),
      [active("before:bg-(--dms-accent-fill)"), active("text-(--ui-primary)")],
    ),
    ...COLOUR_ROOTS.map((token) =>
      fails(
        `${token} in the active branch of a navigationMenu is a colour, with any before:, after: or hover: prefix; a rule that reads only bg and text fails it`,
        compound("navigationMenu", token),
        [active(token)],
      ),
    ),
    ...ACTIVE_STATE_VARIANTS.map((token) =>
      fails(
        `${token} on a link of the navigationMenu colours the current page's item outside the variables; a rule that omits this active-state variant fails it`,
        `export default { navigationMenu: { slots: { link: "text-sm ${token}" } } };`,
        [active(token)],
      ),
    ),
  ],
});

vue.run("no-raw-nav-style in a template", rule, {
  valid: [
    {
      name: "a class behind aria-[current=page]: outside the navigation files and outside the sidebar passes; a rule that reads every template fails it",
      filename: "Card.vue",
      code: `<template><a class="aria-[current=page]:text-primary">x</a></template>`,
    },
    {
      name: "text-muted and hover:bg-elevated inside the sidebar, which the dms-sidebar scope remaps, pass; a rule that reads every semantic colour of the sidebar fails it",
      filename: "DashboardSidebar.vue",
      code: `<template><UDashboardSidebar class="dms-sidebar"><p class="text-muted hover:bg-elevated border-default">x</p></UDashboardSidebar></template>`,
    },
    {
      name: "bg-(--dms-sidebar-bg) on the sidebar reads the variable, as the dms-sidebar class does",
      filename: "Layout.vue",
      code: `<template><UDashboardSidebar class="bg-(--dms-sidebar-bg)" /></template>`,
    },
    {
      name: "a background on an element that is not the sidebar passes in a file that holds it",
      filename: "DashboardSidebar.vue",
      code: `<template><UDashboardSidebar class="dms-sidebar"><div class="bg-default" /></UDashboardSidebar></template>`,
    },
    {
      name: "a color-mix of a nav variable and the active branch of a template passes; a rule that reads a template's active class fails it",
      filename: "components/navigation/Item.vue",
      code: `<template><a class="text-(--dms-nav-active-text) data-[state=open]:bg-elevated">x</a></template>`,
    },
    {
      name: "a ui prop whose body slot has a background passes: only the root is the sidebar's own",
      filename: "Layout.vue",
      code: `<template><UDashboardSidebar class="dms-sidebar" :ui="{ body: 'bg-default' }" /></template>`,
    },
  ],
  invalid: [
    {
      name: "a bg on the UDashboardSidebar, static or bound, is the sidebar's own background; a rule that wants the dms-sidebar class fails it",
      filename: "Layout.vue",
      code: `<template><UDashboardSidebar class="bg-default dms-sidebar" :class="{ 'bg-muted': dim }" /></template>`,
      errors: [
        { message: background("bg-default") },
        { message: background("bg-muted") },
      ],
    },
    {
      name: "the old bg-(--dms-bg-sidebar) is reported, since it reads the page's variable and not the sidebar's",
      filename: "Layout.vue",
      code: `<template><UDashboardSidebar class="bg-(--dms-bg-sidebar)" /></template>`,
      errors: [{ message: background("bg-(--dms-bg-sidebar)") }],
    },
    {
      name: "an element marked data-dms-persistent-sidebar is the sidebar whatever its tag",
      filename: "Layout.vue",
      code: `<template><aside data-dms-persistent-sidebar class="bg-elevated" /></template>`,
      errors: [{ message: background("bg-elevated") }],
    },
    {
      name: "a root slot of the sidebar's ui, in a script constant of a file named for the sidebar, is read like the theme's",
      filename: "DashboardSidebar.vue",
      code: `<script setup lang="ts">const SIDEBAR_UI = { root: "min-h-0 bg-default", body: "bg-muted" };</script><template><UDashboardSidebar class="dms-sidebar" :ui="SIDEBAR_UI" /></template>`,
      errors: [{ message: background("bg-default") }],
    },
    {
      name: "the dashboardSidebar theme's root slot with a bg is reported, and its body slot is not",
      filename: "navigation.ts",
      code: `const dashboardSidebarTheme = { slots: { root: "min-w-15 bg-default", body: "bg-muted" } };`,
      errors: [{ message: background("bg-default") }],
    },
    {
      name: "a template class behind aria-[current=page]: in a navigation file is the current page's item",
      filename: "components/navigation/Menu.vue",
      code: `<template><a class="aria-[current=page]:bg-primary/10 text-sm">x</a></template>`,
      errors: [{ message: active("aria-[current=page]:bg-primary/10") }],
    },
    {
      name: "a bound class behind data-active: in a file named for the sidebar is read",
      filename: "MockupSidebarMenu.vue",
      code: `<template><a :class="['data-active:text-primary', { 'router-link-active': a }]">x</a></template>`,
      errors: [{ message: active("data-active:text-primary") }],
    },
    {
      name: "an arbitrary property class that declares a variable of the sidebar or of the nav, with or without a variant, is reported in any component; a rule that reads only inline styles fails it",
      filename: "Card.vue",
      code: `<template><div class="[--dms-sidebar-bg:red] hover:[--dms-nav-active-bg:blue] [--dms-nav-bar-active-text:red] [--dms-sidebar-nav-active-border:red]" /></template>`,
      errors: [
        { message: declared("--dms-sidebar-bg") },
        { message: declared("--dms-nav-active-bg") },
        { message: declared("--dms-nav-bar-active-text") },
        { message: declared("--dms-sidebar-nav-active-border") },
      ],
    },
    {
      name: "a static style, a :style object and a style.setProperty that declare one are reported; a rule that reads classes only fails it",
      filename: "Card.vue",
      code: `<script setup lang="ts">const move = (el: HTMLElement) => el.style.setProperty("--dms-sidebar-hover", "red");</script><template><div style="--dms-sidebar-bg: red" :style="{ '--dms-sidebar-text': c }" /></template>`,
      errors: [
        { message: declared("--dms-sidebar-hover") },
        { message: declared("--dms-sidebar-bg") },
        { message: declared("--dms-sidebar-text") },
      ],
    },
    {
      name: "a style block of a component that declares one is reported, since the scope is the layout stylesheet's alone",
      filename: "Card.vue",
      code: `<template><div /></template>\n<style>\n.a { --dms-sidebar-active: red; color: var(--dms-sidebar-text) }\n</style>`,
      errors: [{ message: declared("--dms-sidebar-active") }],
    },
  ],
});

css.run("no-raw-nav-style in a stylesheet", rule, {
  valid: [
    {
      name: "the dms-sidebar rule of the layout's stylesheet may declare what it remaps and read what it names; a rule that reports every declaration of a variable of the sidebar fails it",
      filename:
        "packages/dms/frontend-vue/layers/dms-layout/app/assets/css/main.css",
      code: "@layer components {\n  .dms-sidebar {\n    --dms-sidebar-frame: 1px;\n    --ui-text-muted: var(--dms-sidebar-text-muted);\n    background-color: var(--dms-sidebar-bg);\n  }\n}\n",
    },
    {
      name: "a rule that only reads the variables passes",
      filename: "main.css",
      code: ".a { color: var(--dms-nav-active-text); background: var(--dms-sidebar-bg) }\n",
    },
  ],
  invalid: [
    {
      name: "a dms-sidebar rule in any stylesheet but the layout's that declares a variable of the sidebar or the nav is reported; a rule that exempts the selector wherever it sits fails it",
      filename: "layers/my-module/app/assets/css/main.css",
      code: ".dms-sidebar { --dms-sidebar-bg: #000; --dms-nav-active-bg: red }\n",
      errors: [
        { message: declared("--dms-sidebar-bg") },
        { message: declared("--dms-nav-active-bg") },
      ],
    },
    {
      name: "a rule other than dms-sidebar that declares a variable of the sidebar is reported, a nested one under it too; a rule that exempts the file instead of the rule fails it",
      filename:
        "packages/dms/frontend-vue/layers/dms-layout/app/assets/css/main.css",
      code: ".menu { --dms-sidebar-bg: red }\n.dms-sidebar .menu { --dms-nav-active-bg: blue }\n",
      errors: [
        {
          message: declared("--dms-sidebar-bg"),
          line: 1,
          column: 27,
          endColumn: 30,
        },
        {
          message: declared("--dms-nav-active-bg"),
          line: 2,
          column: 43,
          endColumn: 47,
        },
      ],
    },
  ],
});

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
