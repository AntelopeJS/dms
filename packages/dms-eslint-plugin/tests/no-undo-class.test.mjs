import dms from "../src/index.mjs";
import { fails, passes, vue } from "./helpers.mjs";

const BUTTON_WHY =
  "only solid, outline, soft and subtle buttons force a height, a square width and a press scale";

/**
 * @param {string} token
 * @param {string} variant
 * @returns {string} The message for a button class that undoes nothing.
 */
const button = (token, variant) =>
  `'${token}' does nothing on a ${variant} UButton: ${BUTTON_WHY}. Remove it.`;

/**
 * @param {string} token
 * @param {string} step
 * @returns {string} The message for an `xs` input class that undoes nothing.
 */
const input = (token, step) =>
  `'${token}' does nothing on an xs UInput: the compact input keeps one text size on every breakpoint, so text-${step} already sets it. Remove it.`;

/**
 * @param {string} name
 * @param {string} script
 * @param {string} html
 * @param {string[]} messages
 * @returns {import("eslint").RuleTester.InvalidTestCase} A `.vue` file with a script that reports `messages`.
 */
const failsWith = (name, script, html, messages) =>
  fails(
    name,
    `<script setup lang="ts">\n${script}\n</script>\n<template>${html}</template>`,
    messages,
  );

vue.run("no-undo-class", dms.rules["no-undo-class"], {
  valid: [
    passes(
      "a solid button, whose default variant forces them, keeps its undo classes",
      '<UButton class="h-auto w-auto active:scale-100" />',
    ),
    passes(
      "an outline, soft and subtle button keep them",
      '<div><UButton variant="outline" class="h-auto" /><UButton variant="soft" class="w-auto" /><UButton variant="subtle" class="active:scale-100" /></div>',
    ),
    passes(
      "a ghost button's own classes pass",
      '<UButton variant="ghost" class="px-2 sm:w-auto md:h-auto hover:active:scale-100 w-full" />',
    ),
    passes(
      "a block button is w-full, which w-auto undoes",
      '<UButton variant="link" block class="w-auto" />',
    ),
    passes(
      "a button that is ghost on one branch and solid on the other keeps its undo class",
      "<UButton :variant=\"loud ? 'solid' : 'ghost'\" class=\"h-auto\" />",
    ),
    passes(
      "a button whose variant the file cannot resolve keeps its undo class",
      '<UButton :variant="variant" class="h-auto" />',
    ),
    passes(
      "a ghost button written in the u-button form with a bound class that holds no undo class passes",
      "<u-button variant=\"ghost\" :class=\"[open && 'bg-elevated', { 'bg-muted': open }]\" />",
    ),
    passes(
      "an object key that is literally false never applies, and a computed key is no class the rule can read",
      "<UButton variant=\"ghost\" :class=\"{ 'h-auto': false, [name]: open, 'px-2': true }\" />",
    ),
    passes(
      "an md input, the default, keeps md:text-xs",
      '<UInput class="md:text-xs" />',
    ),
    passes(
      "an explicit md, sm and xl input keep md:text-xs",
      '<div><UInput size="md" class="md:text-xs" /><UInput size="sm" class="md:text-xs" /><UInput size="xl" class="md:text-xs" /></div>',
    ),
    passes(
      "md:text-2xs on an xs input changes the desktop size and works",
      '<UInput size="xs" class="md:text-2xs" />',
    ),
    passes(
      "a responsive override of a smaller base keeps md:text-xs",
      '<UInput size="xs" class="text-2xs md:text-xs" />',
    ),
    passes(
      "a base the file cannot read keeps the md:text class",
      '<UInput size="xs" class="text-[13px] md:text-xs" />',
    ),
    passes(
      "a size under a smaller breakpoint or a state keeps md:text-xs, which ends it; a rule that reads the bare size alone calls it useless",
      '<div><UInput size="xs" class="sm:text-sm md:text-xs" /><UInput size="xs" class="sm:text-[14px] md:text-xs" /><UInput size="xs" class="focus:text-sm/5 md:text-xs" /></div>',
    ),
    ...["cls", "cn('text-sm')", "`text-${step}`", "{ [step]: open }"].map(
      (bound) =>
        passes(
          `an xs input with :class="${bound}", which may set its text size, keeps md:text-xs; a rule that takes a class it cannot read for no size reports it`,
          `<UInput size="xs" class="md:text-xs" :class="${bound}" />`,
        ),
    ),
    {
      ...passes(
        "an xs input that is text-sm on one return of a computed keeps md:text-sm, which the other needs; a rule that takes each return for a class it always has reports it",
        '<UInput size="xs" class="md:text-sm" :class="size" />',
      ),
      code: `<script setup lang="ts">
const size = computed(() => {
  if (props.large) return "text-sm";
  return "";
});
</script>
<template><UInput size="xs" class="md:text-sm" :class="size" /></template>`,
    },
    passes(
      "an xs input with a bound size of xs or md keeps md:text-xs",
      "<UInput :size=\"dense ? 'xs' : 'md'\" class=\"md:text-xs\" />",
    ),
    passes(
      "other components and elements are not read",
      '<div><UBadge variant="ghost" class="h-auto" /><button class="h-auto" /><UButtonGroup class="h-auto" /><UTextarea size="xs" class="md:text-xs" /></div>',
    ),
    passes(
      "a prefixed active scale and an unrelated utility pass on a ghost button",
      '<UButton variant="ghost" class="group-hover:h-auto active:scale-95 hover:w-auto" />',
    ),
  ],
  invalid: [
    fails(
      "each undo class of a ghost button names why it does nothing",
      '<UButton variant="ghost" class="h-auto w-auto active:scale-100" />',
      [
        button("h-auto", "ghost"),
        button("w-auto", "ghost"),
        button("active:scale-100", "ghost"),
      ],
    ),
    fails(
      "a bound class object reports an undo class in its keys, alone and inside an array, with several classes in one key; a reader that skips object keys reports none",
      '<div><UButton variant="ghost" :class="{ \'w-auto\': ok }" /><UButton variant="link" :class="[{ \'px-1 h-auto\': ok, \'w-auto\': true }]" /><UButton variant="ghost" :class="{ \'h-auto\': cond ? a : b }" /></div>',
      [
        button("w-auto", "ghost"),
        button("h-auto", "link"),
        button("w-auto", "link"),
        button("h-auto", "ghost"),
      ],
    ),
    failsWith(
      "a class list from a constant and an object reports both: the h-auto string and the w-auto key",
      "const cls = 'h-auto';",
      '<UButton variant="ghost" :class="[cls, { \'w-auto\': true }]" />',
      [button("h-auto", "ghost"), button("w-auto", "ghost")],
    ),
    failsWith(
      "a bound class that repeats the same undo class reports it once at the binding anchor",
      "const cls = 'h-auto h-auto';",
      '<UButton variant="ghost" :class="[cls, cls]" />',
      [button("h-auto", "ghost")],
    ),
    fails(
      "a static class that repeats the same undo class reports each occurrence at its own offset",
      '<UButton variant="ghost" class="h-auto h-auto" />',
      [button("h-auto", "ghost"), button("h-auto", "ghost")],
    ),
    failsWith(
      "an object held in a constant reports its keys",
      "const classes = { 'w-auto': true };",
      '<UButton variant="ghost" :class="classes" />',
      [button("w-auto", "ghost")],
    ),
    fails(
      "a link button reports the same classes, in the u-button form",
      '<u-button variant="link" class="h-auto" />',
      [button("h-auto", "link")],
    ),
    fails(
      "a bare undo class reports next to a prefixed one that works",
      '<UButton variant="ghost" class="sm:w-auto w-auto" />',
      [button("w-auto", "ghost")],
    ),
    fails(
      "a bound variant of ghost and link reports with both named",
      "<UButton :variant=\"plain ? 'link' : 'ghost'\" class=\"h-auto\" />",
      [button("h-auto", "ghost or link")],
    ),
    fails(
      "a bound class reports the undo class of its strings, ternary branches, logical branches and arrays",
      "<UButton variant=\"ghost\" :class=\"[open ? 'h-auto' : 'px-1', hidden && 'w-auto', { 'active:scale-100': open }, 'active:scale-100']\" />",
      [
        button("h-auto", "ghost"),
        button("w-auto", "ghost"),
        button("active:scale-100", "ghost"),
        button("active:scale-100", "ghost"),
      ],
    ),
    failsWith(
      "a bound class, a bound variant and a w-auto read through same-file bindings",
      `import { computed } from "vue";
const VARIANT = "ghost";
const undo = computed(() => "h-auto");`,
      '<UButton :variant="VARIANT" :class="undo" />',
      [button("h-auto", "ghost")],
    ),
    failsWith(
      "a variant resolved through a computed with a block body of two returns",
      `import { computed } from "vue";
const variant = computed(() => {
  if (props.flat) return "link";
  return "ghost";
});`,
      '<UButton :variant="variant" class="active:scale-100" />',
      [button("active:scale-100", "ghost or link")],
    ),
    failsWith(
      "a variant held in a ref",
      `import { ref } from "vue";
const variant = ref("ghost");`,
      '<UButton :variant="variant" class="h-auto" />',
      [button("h-auto", "ghost")],
    ),
    fails(
      "an xs input reports the md:text class that repeats its own size",
      '<UInput size="xs" class="md:text-xs" />',
      [input("md:text-xs", "xs")],
    ),
    fails(
      "an xs input reports md:text-<step> with a line height modifier",
      '<UInput size="xs" class="md:text-xs/4" />',
      [input("md:text-xs/4", "xs")],
    ),
    fails(
      "an xs input whose base is text-2xs reports md:text-2xs",
      '<UInput size="xs" class="text-2xs md:text-2xs" />',
      [input("md:text-2xs", "2xs")],
    ),
    fails(
      "a text colour is no text size, so the base stays xs",
      '<UInput size="xs" class="text-muted sm:text-muted lg:text-sm md:text-xs" />',
      [input("md:text-xs", "xs")],
    ),
    fails(
      "the size is bound to a ternary of xs and xs",
      "<UInput :size=\"dense ? 'xs' : 'xs'\" class=\"md:text-xs\" />",
      [input("md:text-xs", "xs")],
    ),
    fails(
      "the u-input form reports the same",
      '<u-input size="xs" class="md:text-xs" />',
      [input("md:text-xs", "xs")],
    ),
    failsWith(
      "an xs size held in a const",
      'const SIZE = "xs";',
      '<UInput :size="SIZE" :class="[\'md:text-xs\']" />',
      [input("md:text-xs", "xs")],
    ),
    {
      ...fails(
        "the report sits on the token",
        '<UButton variant="ghost" class="px-2 h-auto" />',
        [button("h-auto", "ghost")],
      ),
      errors: [
        {
          message: button("h-auto", "ghost"),
          line: 1,
          column: 48,
          endColumn: 54,
        },
      ],
    },
  ],
});

vue.run("no-undo-class reads the active variant", dms.rules["no-undo-class"], {
  valid: [
    'active-variant="solid"',
    ":active-variant=\"'solid'\"",
    ':activeVariant="tone"',
  ].map((prop) =>
    passes(
      `a ghost button with ${prop} can take a variant that forces a height; a rule that reads only variant removes a class that works`,
      `<UButton variant="ghost" ${prop} :active="on" class="h-auto" />`,
    ),
  ),
  invalid: [
    fails(
      "a ghost button whose active variant is a link forces nothing in either state; a rule that skips every button with an active variant misses it",
      '<UButton variant="ghost" active-variant="link" class="h-auto" />',
      [button("h-auto", "ghost or link")],
    ),
  ],
});
