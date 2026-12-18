import { RuleTester } from "eslint";
import dms from "../src/index.mjs";
import { fixed, fixedFile } from "./helpers/fixes.mjs";
import { EMAIL_FILE, mail } from "./helpers/email.mjs";
import { RADIUS, passes, typescript, use, vue } from "./helpers.mjs";

const rule = dms.rules["no-full-radius"];
const css = new RuleTester({ plugins: { dms }, language: "dms/css" });
const AVATARS =
  "rounded-full is for avatars; any other shape takes the pill radius of the design";
const PILL = "var(--radius-pill)";

/**
 * @param {string} replacement
 * @param {string} token
 * @returns {string} The message of a class.
 */
const useClass = (replacement, token) =>
  `Use ${replacement} instead of '${token}': ${AVATARS}.`;

vue.run("no-full-radius in a class", rule, {
  valid: [
    passes(
      "the pill, the steps and an arbitrary radius pass; a reader that matched rounded-* reports them",
      '<div class="rounded-pill rounded-md rounded-none rounded-t-pill rounded-tl-lg rounded-(--dms-radius-card) rounded-[var(--r)] rounded-[9999px]" />',
    ),
    passes(
      "a class that only holds the word full passes",
      '<div class="w-full h-full rounded-md full-rounded" />',
    ),
    passes(
      "an avatar component keeps rounded-full, whatever the case of its tag; a reader that exempted only UAvatar reports the others",
      '<UAvatar class="rounded-full" /><CardAvatar class="rounded-full" /><user-avatar class="rounded-full" /><DmsAVATAR class="rounded-full" />',
    ),
    passes(
      "a binding on an avatar component keeps it too",
      "<UAvatar :ui=\"{ root: 'rounded-full' }\" :class=\"['rounded-s-full']\" />",
    ),
    {
      name: "a file named for an avatar keeps it in any case; a reader that tested the whole path matches the folder instead",
      filename: "components/ProfileAvatar.vue",
      code: '<template><div class="rounded-full"><span class="rounded-tl-full" /></div></template>',
    },
    {
      name: "a script file named for an avatar keeps every string",
      filename: "composables/useProfileAvatar.ts",
      code: 'export const RING_CLASS = "rounded-full border-thin";',
    },
    {
      name: "a string inside a property named for an avatar keeps it, at any depth, as a Nuxt UI theme writes it",
      filename: "app.config.ts",
      code: 'export default { ui: { avatar: { slots: { root: "rounded-full", image: "rounded-full" } }, userAvatarSize: "rounded-full" } };',
    },
    {
      name: "an e-mail file reports nothing, because a mail client reads no variable",
      filename: EMAIL_FILE,
      code: '<template><p class="rounded-full" /></template>',
    },
  ],
  invalid: [
    fixed(
      "rounded-full is rounded-pill, with the avatar reason in the message",
      '<div class="rounded-full" />',
      [useClass("rounded-pill", "rounded-full")],
      '<div class="rounded-pill" />',
    ),
    fixed(
      "every side and corner form keeps its side; a fix that wrote rounded-pill for all of them drops the side",
      '<div class="rounded-s-full rounded-e-full rounded-t-full rounded-r-full rounded-b-full rounded-l-full rounded-ss-full rounded-se-full rounded-ee-full rounded-es-full rounded-tl-full rounded-tr-full rounded-br-full rounded-bl-full" />',
      [
        "s",
        "e",
        "t",
        "r",
        "b",
        "l",
        "ss",
        "se",
        "ee",
        "es",
        "tl",
        "tr",
        "br",
        "bl",
      ].map((side) => useClass(`rounded-${side}-pill`, `rounded-${side}-full`)),
      '<div class="rounded-s-pill rounded-e-pill rounded-t-pill rounded-r-pill rounded-b-pill rounded-l-pill rounded-ss-pill rounded-se-pill rounded-ee-pill rounded-es-pill rounded-tl-pill rounded-tr-pill rounded-br-pill rounded-bl-pill" />',
    ),
    fixed(
      "a variant prefix and an important mark stay on the fixed class",
      '<div class="hover:rounded-full md:rounded-t-full !rounded-full rounded-full! [&>img]:rounded-full" />',
      [
        useClass("hover:rounded-pill", "hover:rounded-full"),
        useClass("md:rounded-t-pill", "md:rounded-t-full"),
        useClass("!rounded-pill", "!rounded-full"),
        useClass("rounded-pill!", "rounded-full!"),
        useClass("[&>img]:rounded-pill", "[&>img]:rounded-full"),
      ],
      '<div class="hover:rounded-pill md:rounded-t-pill !rounded-pill rounded-pill! [&>img]:rounded-pill" />',
    ),
    fixed(
      "an avatar class name or an avatar parent does not exempt a plain element",
      '<div class="avatar rounded-full"><span class="rounded-full" /></div>',
      [
        useClass("rounded-pill", "rounded-full"),
        useClass("rounded-pill", "rounded-full"),
      ],
      '<div class="avatar rounded-pill"><span class="rounded-pill" /></div>',
    ),
    fixed(
      "an avatar sibling does not exempt the next element",
      '<UAvatar class="rounded-full" /><UButton class="rounded-full" />',
      [useClass("rounded-pill", "rounded-full")],
      '<UAvatar class="rounded-full" /><UButton class="rounded-pill" />',
    ),
    fixedFile(
      "a script string and a tv() slot report; a property whose key merely resembles an avatar elsewhere does not exempt a sibling",
      'export const chip = tv({ slots: { base: "rounded-full px-2", dot: "rounded-full" } });\nexport const chipTheme = { avatar: { root: "rounded-full" }, chip: { root: "rounded-s-full" } };',
      [
        useClass("rounded-pill", "rounded-full"),
        useClass("rounded-pill", "rounded-full"),
        useClass("rounded-s-pill", "rounded-s-full"),
      ],
      'export const chip = tv({ slots: { base: "rounded-pill px-2", dot: "rounded-pill" } });\nexport const chipTheme = { avatar: { root: "rounded-full" }, chip: { root: "rounded-s-pill" } };',
      "chip.ts",
    ),
  ],
});

vue.run("no-full-radius in a declaration", rule, {
  valid: [
    passes(
      "a step, a variable, a zero and the pill pass",
      '<p style="border-radius: 8px; border-radius: var(--radius-pill); border-radius: 0; border-top-left-radius: 49%; border-radius: inherit" />',
    ),
    {
      name: "an e-mail file keeps the concrete radius, where a mail client drops var()",
      ...mail("", "border-radius: 9999px; border-radius: 50%"),
    },
    {
      name: "a file named for an avatar keeps its true circle",
      filename: "UserAvatar.vue",
      code: '<template><p style="border-radius: 50%" /></template><style>.a { border-radius: 9999px }</style>',
    },
  ],
  invalid: [
    fixed(
      "9999px and up, calc(infinity * 1px) and 50% and up are full radii; a reader that read the pixels alone misses the percentage",
      '<p style="border-radius: 9999px; border-radius: calc(infinity * 1px); border-radius: 50%; border-radius: 100%; border-radius: 99999px" />',
      [
        `Use ${PILL} instead of 'border-radius: 9999px': ${AVATARS}.`,
        `Use ${PILL} instead of 'border-radius: calc(infinity * 1px)': ${AVATARS}.`,
        `Use ${PILL} instead of 'border-radius: 50%': ${AVATARS}.`,
        `Use ${PILL} instead of 'border-radius: 100%': ${AVATARS}.`,
        `Use ${PILL} instead of 'border-radius: 99999px': ${AVATARS}.`,
      ],
      `<p style="border-radius: ${PILL}; border-radius: ${PILL}; border-radius: ${PILL}; border-radius: ${PILL}; border-radius: ${PILL}" />`,
    ),
    fixed(
      "every longhand, physical and logical, is a radius",
      '<p style="border-top-left-radius: 50%; border-top-right-radius: 50%; border-bottom-right-radius: 50%; border-bottom-left-radius: 50%; border-start-start-radius: 50%; border-start-end-radius: 50%; border-end-start-radius: 50%; border-end-end-radius: 50%" />',
      [
        "border-top-left-radius",
        "border-top-right-radius",
        "border-bottom-right-radius",
        "border-bottom-left-radius",
        "border-start-start-radius",
        "border-start-end-radius",
        "border-end-start-radius",
        "border-end-end-radius",
      ].map(
        (property) => `Use ${PILL} instead of '${property}: 50%': ${AVATARS}.`,
      ),
      `<p style="${[
        "border-top-left-radius",
        "border-top-right-radius",
        "border-bottom-right-radius",
        "border-bottom-left-radius",
        "border-start-start-radius",
        "border-start-end-radius",
        "border-end-start-radius",
        "border-end-end-radius",
      ]
        .map((property) => `${property}: ${PILL}`)
        .join("; ")}" />`,
    ),
    fixed(
      "a shorthand fixes each full component and keeps the others; a fix that replaced the whole value drops the 0",
      '<p style="border-radius: 9999px 0 0 9999px; border-radius: 8px 9999px !important" />',
      [
        `Use ${PILL} for 9999px in 'border-radius: 9999px 0 0 9999px': ${AVATARS}.`,
        `Use ${PILL} for 9999px in 'border-radius: 9999px 0 0 9999px': ${AVATARS}.`,
        `Use ${PILL} for 9999px in 'border-radius: 8px 9999px !important': ${AVATARS}.`,
      ],
      `<p style="border-radius: ${PILL} 0 0 ${PILL}; border-radius: 8px ${PILL} !important" />`,
    ),
    fixedFile(
      "a <style> block and a script style object are declarations",
      "<template><p /></template>\n<script setup>\nconst s = { style: { borderRadius: '9999px' } };\n</script>\n<style>\n.a { border-radius: 50% }\n</style>\n",
      [
        `Use ${PILL} instead of 'borderRadius: 9999px': ${AVATARS}.`,
        `Use ${PILL} instead of 'border-radius: 50%': ${AVATARS}.`,
      ],
      `<template><p /></template>\n<script setup>\nconst s = { style: { borderRadius: '${PILL}' } };\n</script>\n<style>\n.a { border-radius: ${PILL} }\n</style>\n`,
      "Card.vue",
    ),
  ],
});

css.run("no-full-radius in a stylesheet", rule, {
  valid: [
    {
      name: "a stylesheet of an avatar keeps its circle",
      filename: "avatar.css",
      code: ".a { border-radius: 50%; @apply rounded-full; }\n",
    },
    {
      name: "the pill and a step pass",
      filename: "main.css",
      code: ".a { border-radius: var(--radius-pill); @apply rounded-pill rounded-md; }\n",
    },
  ],
  invalid: [
    fixedFile(
      "a declaration and an @apply are fixed in place",
      ".a { border-radius: 9999px; @apply rounded-t-full text-sm; }\n",
      [
        `Use ${PILL} instead of 'border-radius: 9999px': ${AVATARS}.`,
        useClass("rounded-t-pill", "rounded-t-full"),
      ],
      `.a { border-radius: ${PILL}; @apply rounded-t-pill text-sm; }\n`,
      "main.css",
    ),
  ],
});

vue.run(
  "no-off-scale-radius names the pill, where no-full-radius would report the same value twice",
  dms.rules["no-off-scale-radius"],
  {
    valid: [],
    invalid: [
      {
        name: "an arbitrary full radius in a class names rounded-pill, not rounded-full",
        filename: "Card.vue",
        code: '<template><div class="rounded-[9999px] sm:rounded-t-[50%]" /></template>',
        errors: [
          { message: use("rounded-pill", "rounded-[9999px]", RADIUS) },
          { message: use("sm:rounded-t-pill", "sm:rounded-t-[50%]", RADIUS) },
        ],
      },
      {
        name: "the choices of an off-scale radius end with the pill",
        filename: "Card.vue",
        code: '<template><div class="rounded-[10px_0_0_10px]" /></template>',
        errors: [
          {
            message:
              "'rounded-[10px_0_0_10px]' is off the radius scale: use rounded-xs, rounded-sm, rounded-md, rounded-lg, rounded-xl or rounded-pill.",
          },
        ],
      },
      {
        name: "an e-mail declaration keeps the concrete full radius, since a mail client drops var()",
        filename: EMAIL_FILE,
        code: '<template><p style="border-radius: 50%" /></template>',
        errors: [
          {
            message: use("9999px (radius-full)", "border-radius: 50%", RADIUS),
          },
        ],
      },
    ],
  },
);

typescript.run(
  "no-full-radius keeps its e-mail and avatar exemptions in a script",
  rule,
  {
    valid: [
      {
        name: "a string inside a property keyed avatar in any case passes",
        filename: "theme.ts",
        code: 'export const groupTheme = { AvatarGroup: { base: "rounded-full" } };',
      },
    ],
    invalid: [],
  },
);
