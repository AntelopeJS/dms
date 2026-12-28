import dms from "../src/index.mjs";
import { typescript, vue } from "./helpers.mjs";

const border = dms.rules["no-raw-border-width"];
const SLOT = "§";
const BORDER_REASON =
  "border widths come from --border-width-thin and --border-width-thick";
const AVATARS =
  "rounded-full is for avatars; any other shape takes the pill radius of the design";
const MONO =
  "font-mono is the code font: put code in <code>, <pre>, <kbd> or <samp>; use font-label for labels, IDs, counts and metadata, font-data for values and amounts.";

/**
 * @param {string} template A file with `§` where the class `border` is written.
 * @param {string} filename
 * @param {string} name
 * @returns {import("eslint").RuleTester.InvalidTestCase} The file, which reports each `border` and fixes it to `border-thin`.
 */
function reads(name, template, filename) {
  const places = template.split(SLOT).length - 1;
  return {
    name,
    filename,
    code: template.replaceAll(SLOT, "border"),
    errors: Array.from({ length: places }, () => ({
      message: `Use border-thin instead of 'border': ${BORDER_REASON}.`,
    })),
    output: template.replaceAll(SLOT, "border-thin"),
  };
}

/**
 * @param {string} name
 * @param {string} code
 * @returns {import("eslint").RuleTester.ValidTestCase} A script that holds `border` where no class list is written.
 */
function ignores(name, code) {
  return { name, filename: "view.ts", code };
}

const TW_MERGE_GROUPS =
  '{ extend: { classGroups: { "border-w-t": [{ "border-t": ["thin"] }] } } }';

typescript.run("a string outside a class position is no class", border, {
  valid: [
    ignores(
      "an object key; a reader that took every string of a script for classes rewrites the key",
      'export const widths = { "border": 1, "border-t": 2 };',
    ),
    ignores(
      "a word of a message; a reader that took every string for classes rewrites the sentence",
      'export const hint = { message: "use border-thin, not border" };\nexport const fail = () => { throw new Error("border"); };',
    ),
    ignores(
      "the groups of a tailwind-merge config; a reader that took every string for classes breaks the merge",
      `export const merge = extendTailwindMerge(${TW_MERGE_GROUPS});`,
    ),
    ignores(
      "the twMergeConfig of createTV; a reader that read every string of the call reports a group key",
      `export const make = createTV({ twMergeConfig: ${TW_MERGE_GROUPS} });`,
    ),
    ignores(
      "the second argument of tv() is the merge options and no theme; a reader that read both arguments reports a group key",
      `export const card = tv({ base: "border-thin" }, { twMergeConfig: ${TW_MERGE_GROUPS} });`,
    ),
    ignores(
      "a plain constant; a reader that took a constant for classes rewrites its text",
      'const label = "border";\nexport const text = label;',
    ),
    ignores(
      "a defaultVariants value names a variant and no class; a reader that read a whole theme reports it",
      'export const card = tv({ variants: { edge: { border: "border-thin" } }, defaultVariants: { edge: "border" } });',
    ),
    ignores(
      "a compound selector names a variant and no class; a reader that read every string of compoundVariants reports it",
      'export const card = tv({ variants: { edge: { border: "border-thin" } }, compoundVariants: [{ edge: "border", class: "border-thin" }] });',
    ),
    ignores(
      "the key of a theme is a variant name; a reader that read the keys of a theme reports it",
      'export const card = tv({ slots: { border: "border-thin" }, variants: { border: { border: "border-thin" } } });',
    ),
    ignores(
      "a member picked by a variable names no class, and neither does a getter of another name",
      'el[className] = "border";\nexport class Row { get label() { return "border"; } }',
    ),
    ignores(
      "a class list reaches only the property its path picks; a reader that read the whole object reports the label",
      'const LOOKS = { on: { class: "border-thin", label: "border" } };\nexport const a = cn(LOOKS[state].class);',
    ),
  ],
  invalid: [],
});

typescript.run(
  "a plain string is no class for the other class rules",
  dms.rules["no-full-radius"],
  {
    valid: [
      ignores(
        "a tailwind-merge group key; a reader that took every string for classes rewrites rounded-full",
        'export const merge = extendTailwindMerge({ extend: { classGroups: { "rounded-t": [{ "rounded-full": ["pill"] }] } } });',
      ),
      ignores(
        "a plain constant; a reader that took a constant for classes reports it",
        'export const shape = "rounded-full";',
      ),
    ],
    invalid: [
      {
        name: "a class-named constant is read; a rule that read no script string misses it",
        filename: "view.ts",
        code: 'export const SHAPE_CLASS = "rounded-full";',
        errors: [
          {
            message: `Use rounded-pill instead of 'rounded-full': ${AVATARS}.`,
          },
        ],
        output: 'export const SHAPE_CLASS = "rounded-pill";',
      },
    ],
  },
);

typescript.run(
  "a plain string is no class for no-mono-outside-code",
  dms.rules["no-mono-outside-code"],
  {
    valid: [
      ignores(
        "a plain constant; a reader that took a constant for classes reports it",
        'export const family = "font-mono";',
      ),
      ignores(
        "a message; a reader that took every string for classes reports the word",
        'export const hint = { message: "set font-mono on the code element" };',
      ),
    ],
    invalid: [
      {
        name: "a class-named constant is read; a rule that read no script string misses it",
        filename: "view.ts",
        code: 'export const FACE_CLASS = "font-mono";',
        errors: [
          {
            message: MONO,
            suggestions: [
              {
                desc: "Use font-data.",
                output: 'export const FACE_CLASS = "font-data";',
              },
            ],
          },
        ],
        output: 'export const FACE_CLASS = "font-label";',
      },
    ],
  },
);

typescript.run(
  "no-unknown-variable reads every string of a script",
  dms.rules["no-unknown-variable"],
  {
    valid: [],
    invalid: [
      {
        name: "a variable in a plain string; a reader that dropped the strings outside a class position misses it",
        filename: "view.ts",
        code: 'export const color = "var(--nope)";',
        errors: [
          {
            message:
              "'--nope' is no variable of the design: use a token such as --ui-primary, or add it to design/.",
          },
        ],
      },
    ],
  },
);

vue.run("a class position of a template", border, {
  valid: [],
  invalid: [
    reads(
      "a static class attribute",
      '<template><div class="§" /></template>',
      "Card.vue",
    ),
    reads(
      "a :class string",
      "<template><div :class=\"'§'\" /></template>",
      "Card.vue",
    ),
    reads(
      "a :class array and its conditional; a reader that read the array alone misses the branches",
      "<template><div :class=\"[on ? '§' : 'p-2', other && '§']\" /></template>",
      "Card.vue",
    ),
    reads(
      "a :class object reads its string keys, which a Vue class object writes as the classes",
      "<template><div :class=\"{ '§': on }\" /></template>",
      "Card.vue",
    ),
    reads(
      "a :ui object; a reader that read the keys of a theme alone misses the values",
      "<template><UButton :ui=\"{ base: '§' }\" /></template>",
      "Card.vue",
    ),
    reads(
      "a ui property of the script",
      '<script setup lang="ts">\nconst props = { ui: { base: "§" } };\n</script>',
      "Card.vue",
    ),
    reads(
      "a constant of <script setup> that :class reads; a reader that did not follow an identifier misses it",
      '<script setup lang="ts">\nconst FRAME = "§";\n</script>\n<template><div :class="FRAME" /></template>',
      "Card.vue",
    ),
    reads(
      "a computed that :class reads; a reader that stopped at the call misses its getter",
      '<script setup lang="ts">\nconst frame = computed(() => (on.value ? "§" : ""));\n</script>\n<template><div :class="frame" /></template>',
      "Card.vue",
    ),
    reads(
      "a v-for alias reads the items of the list it iterates",
      '<script setup lang="ts">\nconst FRAMES = ["§", "§"];\n</script>\n<template><li v-for="frame in FRAMES" :class="frame" /></template>',
      "Card.vue",
    ),
    reads(
      "a destructured v-for alias picks its property; a reader that read every property of an item reports the name",
      '<script setup lang="ts">\nconst ROWS = [{ tone: "§", name: "border" }];\n</script>\n<template><li v-for="{ tone } in ROWS" :class="tone" /></template>',
      "Card.vue",
    ),
  ],
});

typescript.run("a class position of a script", border, {
  valid: [],
  invalid: [
    reads(
      "a ui property of an app.config",
      'export default defineAppConfig({ ui: { button: { slots: { base: "§" } } } });',
      "app.config.ts",
    ),
    reads(
      "each place of a tv() theme: base, slots, variants and the class of a compound",
      'export const card = tv({ base: "§", slots: { root: "§" }, variants: { size: { sm: "§" } }, compoundVariants: [{ size: "sm", class: "§" }] });',
      "card.ts",
    ),
    reads(
      "the joiners cn, twMerge and clsx",
      'export const a = cn("§", on && "§");\nexport const b = twMerge("§");\nexport const c = clsx({ "§": on });',
      "join.ts",
    ),
    reads(
      "the return of a function named for a class, written as a declaration and as an arrow",
      'function badgeClass() { return "§"; }\nexport const rowClass = () => "§";',
      "classes.ts",
    ),
    reads(
      "a constant named *_CLASS",
      'export const FRAME_CLASS = "§";',
      "frame.ts",
    ),
    ...["", " as const", " satisfies Record<string, unknown>"].map((cast) =>
      reads(
        `a map in a constant named *_CLASSES, written {…}${cast}; a reader that takes a cast object for a class list misses the nested classes`,
        `export const CARD_CLASSES = { base: "§", sizes: { sm: "§" } }${cast};`,
        "card.ts",
      ),
    ),
    reads(
      "a constant that a joiner reads; a reader that read the joiner's literals alone misses it",
      'const FRAME = "§";\nexport const merged = cn(FRAME);',
      "frame.ts",
    ),
    reads(
      "a member of a constant map",
      'const SIZES = { sm: "§", lg: "§" };\nexport const size = (key: "sm" | "lg") => cn(SIZES[key]);',
      "size.ts",
    ),
    {
      name: "a path picks one property: the class is read and the sibling label is not",
      filename: "looks.ts",
      code: 'const LOOKS = { on: { class: "border", label: "border" } };\nexport const look = (state: "on") => cn(LOOKS[state].class);',
      errors: [
        {
          message: `Use border-thin instead of 'border': ${BORDER_REASON}.`,
          line: 1,
        },
      ],
      output:
        'const LOOKS = { on: { class: "border-thin", label: "border" } };\nexport const look = (state: "on") => cn(LOOKS[state].class);',
    },
    reads(
      "an assignment to className",
      'export function paint(el: HTMLElement) { el.className = "§"; }',
      "paint.ts",
    ),
    reads(
      "an assignment through a quoted key; a reader that skips every computed member misses it",
      'export function paint(el: HTMLElement) { el["className"] = "§"; }',
      "paint.ts",
    ),
    reads(
      "a getter and a method of a class; a reader that knows the fields of a class alone misses both",
      'export class Row { get className() { return "§"; } static cellClass() { return "§"; } }',
      "row.ts",
    ),
    reads(
      "a destructuring default, of a constant and of a parameter; a reader that stops at the pattern misses it",
      'const { classes = "§" } = props;\nexport function row({ headerClass: header = "§" }) { return [classes, header]; }',
      "row.ts",
    ),
    reads(
      "a classList call",
      'export function paint(el: HTMLElement) { el.classList.add("§"); el.classList.toggle("§", true); }',
      "paint.ts",
    ),
  ],
});

typescript.run("a cycle of constants and functions ends", border, {
  valid: [
    ignores(
      "a function that reads its own cache; a reader that follows a member of the function into the function overflows the stack",
      "export function iconClass(k) { return iconClass.cache[k]; }\niconClass.cache = {};",
    ),
  ],
  invalid: [
    reads(
      "the class beside the cycle is read; a reader that gives up on a function with a cycle misses it",
      'export function iconClass(k) { return iconClass.cache[k] ?? "§"; }\niconClass.cache = {};',
      "view.ts",
    ),
  ],
});

typescript.run("a member of a wrapped value is read", border, {
  valid: [
    ignores(
      "another member of the same value; a reader that drops the path reads every string of the object",
      'const look = computed(() => ({ root: "p-2", label: "border" }));\nexport const a = cn(look.value.root);',
    ),
  ],
  invalid: [
    [
      "the value of a computed",
      'const frame = computed(() => (on ? "§" : ""));\nexport const a = cn(frame.value);',
    ],
    [
      "a member of an unref",
      'const LOOK = { root: "§", label: "border" };\nexport const a = cn(unref(LOOK).root);',
    ],
    [
      "a member of what a function returns",
      'function look() { return { root: "§", label: "border" }; }\nexport const a = cn(look().root);',
    ],
  ].map(([name, code]) =>
    reads(
      `${name}; a reader that stops at a call with a member to pick misses it`,
      code.replace('"border"', '"p-2"'),
      "view.ts",
    ),
  ),
});

vue.run("a member of a wrapped value is read in a template", border, {
  valid: [],
  invalid: [
    [
      '<p :class="look.root" />',
      'const look = computed(() => ({ root: "§", label: "p-2" }));',
    ],
    [
      '<p v-for="row in rows" :class="row.tone" />',
      'const rows = ref([{ tone: "§", name: "p-2" }]);',
    ],
  ].map(([html, script]) =>
    reads(
      `${html}; a reader that stops at a call with a member to pick misses it`,
      `<script setup>\n${script}\n</script>\n<template>${html}</template>`,
      "Card.vue",
    ),
  ),
});

typescript.run("a variant named style holds classes", border, {
  valid: [],
  invalid: [
    reads(
      "a variant named style; a rule that reads every style key as CSS misses its classes",
      'export const card = tv({ variants: { style: { solid: "§ p-2", ghost: "§" } } });',
      "card.ts",
    ),
  ],
});
