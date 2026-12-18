import { RuleTester } from "eslint";
import dms from "../src/index.mjs";
import { EMAIL_FILE } from "./helpers/email.mjs";
import { fails, passes, typescript, vue } from "./helpers.mjs";

const rule = dms.rules["no-raw-effect"];
const css = new RuleTester({ plugins: { dms }, language: "dms/css" });

/**
 * @param {string} token
 * @returns {{ message: RegExp }}
 */
const blur = (token) => ({
  message: new RegExp(
    `^'${escaped(token)}' blurs the backdrop with a value of its own: use backdrop-blur-\\(--dms-blur-<purpose>\\), which the design system sets: --dms-blur-badge, --dms-blur-chrome or --dms-blur-veil\\.$`,
    "u",
  ),
});

/**
 * @param {string} token
 * @param {string} what
 * @returns {{ message: RegExp }}
 */
const gradient = (token, what) => ({
  message: new RegExp(
    `^'${escaped(token)}' ${what}: a gradient comes from a themed image, bg-\\(image:--dms-<purpose>-image\\), which the design system sets: --dms-[\\w-]+-image, .*--dms-wash-warning-image or --dms-workspace-mark-image\\. Add a purpose to the design system when none fits\\.${token.includes("conic") ? " A transparency checkerboard is bg-\\(image:--dms-checkerboard-image\\) with bg-size-\\(--dms-checkerboard-size\\), or the dms-checkerboard class\\." : ""}$`,
    "u",
  ),
});

/**
 * @param {string} token
 * @returns {{ message: RegExp }}
 */
const bareLength = (token) => ({
  message: new RegExp(
    `^'${escaped(token)}' reads a blur length as a whole filter, which draws nothing: use backdrop-blur-\\(--dms-blur-<purpose>\\), or backdrop-filter-\\(--dms-surface-backdrop\\) for the surface's filter\\.$`,
    "u",
  ),
});

/** @param {string} text @returns {string} */
const escaped = (text) => text.replaceAll(/[$()*+.?[\\\]^{|}]/gu, "\\$&");

/**
 * @param {string} name
 * @param {string} html
 * @param {{ message: RegExp }[]} errors
 * @returns {import("eslint").RuleTester.InvalidTestCase}
 */
const reports = (name, html, errors) => ({
  ...fails(name, html, []),
  errors,
});

vue.run("no-raw-effect in a class", rule, {
  valid: [
    passes(
      "a blur that reads a themed variable passes, in each way Tailwind writes a variable and under a variant; a reader that refuses every blur reports them",
      '<div class="backdrop-blur-(--dms-blur-veil) backdrop-blur-(length:--dms-blur-chrome) backdrop-blur-[var(--dms-blur-badge)] data-[state=open]:backdrop-blur-(--dms-blur-veil)" />',
    ),
    passes(
      "an image that reads a themed variable passes, with a state variant and a pseudo-element; a reader that refuses every background image reports them",
      '<div class="bg-(image:--dms-wash-primary-image) hover:bg-(image:--dms-row-current-image) after:bg-(image:--dms-loading-sweep-image)" />',
    ),
    passes(
      "the images a design system sets without a name ending in -image pass, as a class and as an arbitrary declaration, next to a themed blur; a reader that takes an image from the suffix of its name reports them",
      '<div class="bg-(image:--dms-canvas-layer) bg-[image:var(--dms-canvas-glow)] [background:var(--dms-surface-ground-layer)] [background-image:var(--dms-canvas-layer)] backdrop-blur-(--dms-blur-veil)" />',
    ),
    passes(
      "the themed checkerboard passes as a class with its themed tile, and as a declaration; a reader that refuses a conic image or an arbitrary size variable reports it",
      '<div class="bg-(image:--dms-checkerboard-image) bg-size-(--dms-checkerboard-size) dms-checkerboard [background-image:var(--dms-checkerboard-image)]" />',
    ),
    passes(
      "a background colour, a size, a position, a repeat and an opacity pass; a reader that matches every bg- class reports them",
      '<div class="bg-default bg-(--ui-bg) bg-primary/10 bg-[length:14px_14px] bg-size-[100%_12px] bg-center bg-no-repeat bg-none" />',
    ),
    passes(
      "a mask gradient and the other filters pass, since they draw no background; a reader that matches any gradient( or any blur reports them",
      '<div class="[mask-image:linear-gradient(to_bottom,black,transparent)] blur-[3px] backdrop-saturate-150 [background:var(--dms-wash-warning-image)] [backdrop-filter:blur(var(--dms-blur-veil))]" />',
    ),
    passes(
      "the backdrop-filter utility passes with a themed blur, a themed variable or none, and a background image reads a themed image in each way Tailwind writes it; a reader that refuses every backdrop-filter or every bg-(image:) reports them",
      '<div class="backdrop-filter-[blur(var(--dms-blur-veil))] backdrop-filter-(--dms-surface-backdrop) backdrop-filter-(filter:--dms-surface-backdrop) backdrop-filter-none bg-[image:var(--dms-wash-info-image)] [background:var(--dms-wash-warning-image)] [border-image:var(--dms-wash-info-image)]" />',
    ),
    passes(
      "a filter list that joins a themed blur with an underscore passes; a reader that stops at the first function or reads only a bare blur( refuses it",
      '<div class="[backdrop-filter:saturate(1.5)_blur(var(--dms-blur-chrome))] backdrop-filter-[saturate(150%)_blur(var(--dms-blur-veil))]" />',
    ),
    passes(
      "classes that only start like a stop pass; a reader that matches by prefix without the hyphen reports them",
      '<div class="top-0 tracking-wide translate-x-1 tooltip viaduct fromage" />',
    ),
    {
      name: "an e-mail file reports nothing, because a mail client reads no variable",
      filename: EMAIL_FILE,
      code: '<template><p class="backdrop-blur-sm bg-linear-to-b" /></template>',
    },
  ],
  invalid: [
    reports(
      "a step, the bare class, none, a literal, a Tailwind theme variable and a variable of no theme are refused; a reader that lets a step or any var() through passes them",
      '<div class="backdrop-blur backdrop-blur-xs backdrop-blur-sm backdrop-blur-3xl backdrop-blur-none backdrop-blur-[3px] backdrop-blur-(--blur-xs) backdrop-blur-[var(--b)]" />',
      [
        blur("backdrop-blur"),
        blur("backdrop-blur-xs"),
        blur("backdrop-blur-sm"),
        blur("backdrop-blur-3xl"),
        blur("backdrop-blur-none"),
        blur("backdrop-blur-[3px]"),
        blur("backdrop-blur-(--blur-xs)"),
        blur("backdrop-blur-[var(--b)]"),
      ],
    ),
    reports(
      "a blur under a variant names the whole class; a reader that reads only the bare utility misses it",
      '<div class="hover:backdrop-blur-md max-sm:backdrop-blur-none!" />',
      [blur("hover:backdrop-blur-md"), blur("max-sm:backdrop-blur-none!")],
    ),
    reports(
      "an arbitrary property that blurs without a themed variable is refused, also next to a themed one; a reader that tests only the class forms misses it",
      '<div class="[backdrop-filter:blur(8px)] [-webkit-backdrop-filter:blur(8px)] [backdrop-filter:blur(8px)_var(--dms-blur-veil)]" />',
      [
        blur("[backdrop-filter:blur(8px)]"),
        blur("[-webkit-backdrop-filter:blur(8px)]"),
        blur("[backdrop-filter:blur(8px)_var(--dms-blur-veil)]"),
      ],
    ),
    reports(
      "the backdrop-filter utility blurs like backdrop-blur and is refused with a blur of its own, a variable of no theme or a themed variable next to a literal; a reader that checks backdrop-blur and the arbitrary property only lets it through",
      '<div class="backdrop-filter-[blur(12px)] backdrop-filter-[blur(8px)_var(--dms-blur-veil)] backdrop-filter-(--blur) backdrop-filter-(filter:--dms-radius-card) hover:backdrop-filter-[blur(4px)]" />',
      [
        blur("backdrop-filter-[blur(12px)]"),
        blur("backdrop-filter-[blur(8px)_var(--dms-blur-veil)]"),
        blur("backdrop-filter-(--blur)"),
        blur("backdrop-filter-(filter:--dms-radius-card)"),
        blur("hover:backdrop-filter-[blur(4px)]"),
      ],
    ),
    reports(
      "a blur length read as a whole filter is refused and names backdrop-blur; a reader that accepts every --dms-blur-* variable in the variable form passes it",
      '<div class="backdrop-filter-(--dms-blur-chrome) backdrop-filter-(filter:--dms-blur-veil)" />',
      [
        bareLength("backdrop-filter-(--dms-blur-chrome)"),
        bareLength("backdrop-filter-(filter:--dms-blur-veil)"),
      ],
    ),
    reports(
      "a blur joined to another filter function with an underscore is refused, in the utility and the property; a reader that matches only a blur( after a word boundary or a space lets it through",
      '<div class="backdrop-filter-[saturate(150%)_blur(4px)] [backdrop-filter:saturate(1.5)_blur(4px)]" />',
      [
        blur("backdrop-filter-[saturate(150%)_blur(4px)]"),
        blur("[backdrop-filter:saturate(1.5)_blur(4px)]"),
      ],
    ),
    reports(
      "a blur that reads a variable of the design system that is no blur is refused, in the class, the arbitrary value and the property; a reader that accepts any --dms-* variable passes a radius as a blur",
      '<div class="backdrop-blur-(--dms-radius-card) backdrop-blur-(length:--dms-surface-card) backdrop-blur-[var(--dms-radius-card)] [backdrop-filter:blur(var(--dms-radius-card))]" />',
      [
        blur("backdrop-blur-(--dms-radius-card)"),
        blur("backdrop-blur-(length:--dms-surface-card)"),
        blur("backdrop-blur-[var(--dms-radius-card)]"),
        blur("[backdrop-filter:blur(var(--dms-radius-card))]"),
      ],
    ),
    reports(
      "a background image that reads a variable that is no themed image is refused, whatever its prefix; a reader that accepts any --dms-* variable passes a radius as an image",
      '<div class="bg-(image:--dms-radius-card) bg-(image:--ui-bg) bg-[image:var(--dms-blur-veil)] hover:bg-(image:--dms-image)" />',
      [
        gradient(
          "bg-(image:--dms-radius-card)",
          "reads a variable that is no themed image",
        ),
        gradient(
          "bg-(image:--ui-bg)",
          "reads a variable that is no themed image",
        ),
        gradient(
          "bg-[image:var(--dms-blur-veil)]",
          "reads a variable that is no themed image",
        ),
        gradient(
          "hover:bg-(image:--dms-image)",
          "reads a variable that is no themed image",
        ),
      ],
    ),
    reports(
      "an arbitrary border image or list marker with a gradient is refused like a background; a reader that tests only background and background-image lets it through",
      '<div class="[border-image:linear-gradient(red,blue)_1] [border-image-source:radial-gradient(red,blue)] [list-style-image:conic-gradient(red,blue)]" />',
      [
        gradient(
          "[border-image:linear-gradient(red,blue)_1]",
          "draws a gradient",
        ),
        gradient(
          "[border-image-source:radial-gradient(red,blue)]",
          "draws a gradient",
        ),
        gradient(
          "[list-style-image:conic-gradient(red,blue)]",
          "draws a gradient",
        ),
      ],
    ),
    reports(
      "every gradient image utility is refused, linear, radial, conic, the v3 direction and one that reads a variable; a reader that checks only bg-linear-to-* misses the rest",
      '<div class="bg-linear-to-b bg-linear-100 bg-linear-(--angle) bg-radial bg-radial-[at_50%_50%] bg-conic-180 bg-gradient-to-r" />',
      [
        gradient("bg-linear-to-b", "draws a gradient"),
        gradient("bg-linear-100", "draws a gradient"),
        gradient("bg-linear-(--angle)", "draws a gradient"),
        gradient("bg-radial", "draws a gradient"),
        gradient("bg-radial-[at_50%_50%]", "draws a gradient"),
        gradient("bg-conic-180", "draws a gradient"),
        gradient("bg-gradient-to-r", "draws a gradient"),
      ],
    ),
    reports(
      "every stop utility is refused, with its position, a colour, a variable, an opacity and a variant; a reader that checks only from- misses via- and to-",
      '<div class="from-primary-500 via-(--ui-assistant)/25 to-transparent from-30% to-70% after:from-transparent" />',
      [
        gradient("from-primary-500", "sets a gradient stop"),
        gradient("via-(--ui-assistant)/25", "sets a gradient stop"),
        gradient("to-transparent", "sets a gradient stop"),
        gradient("from-30%", "sets a gradient stop"),
        gradient("to-70%", "sets a gradient stop"),
        gradient("after:from-transparent", "sets a gradient stop"),
      ],
    ),
    reports(
      "an arbitrary gradient background is refused whatever its kind and its type hint; a reader that matches only bg-[linear-gradient( misses the repeating and the radial ones",
      '<div class="bg-[repeating-linear-gradient(-45deg,red_0_1px,transparent_1px_10px)] bg-[radial-gradient(var(--ui-border)_1px,transparent_1px)] bg-[image:linear-gradient(red,blue)]" />',
      [
        gradient(
          "bg-[repeating-linear-gradient(-45deg,red_0_1px,transparent_1px_10px)]",
          "draws a gradient",
        ),
        gradient(
          "bg-[radial-gradient(var(--ui-border)_1px,transparent_1px)]",
          "draws a gradient",
        ),
        gradient("bg-[image:linear-gradient(red,blue)]", "draws a gradient"),
      ],
    ),
    reports(
      "an arbitrary background property with a gradient is refused; a reader that tests only bg-[...] misses it",
      '<div class="[background:linear-gradient(red,blue),var(--ui-bg)] [background-image:radial-gradient(red,blue)]" />',
      [
        gradient(
          "[background:linear-gradient(red,blue),var(--ui-bg)]",
          "draws a gradient",
        ),
        gradient(
          "[background-image:radial-gradient(red,blue)]",
          "draws a gradient",
        ),
      ],
    ),
  ],
});

typescript.run("no-raw-effect in a script", rule, {
  valid: [
    {
      name: "a tv() slot with themed variables passes",
      filename: "card.ts",
      code: 'export const card = tv({ slots: { base: "bg-(image:--dms-wash-primary-image) backdrop-blur-(--dms-blur-chrome)" } });',
    },
  ],
  invalid: [
    {
      name: "a tv() slot and a template literal report the blur and the gradient; a reader that reads only template markup misses them",
      filename: "card.ts",
      code: 'export const card = tv({ slots: { base: "bg-linear-to-b from-a to-b backdrop-blur-sm" } });\nexport const veilClass = `backdrop-blur-xs ${x}`;',
      errors: [
        gradient("bg-linear-to-b", "draws a gradient"),
        gradient("from-a", "sets a gradient stop"),
        gradient("to-b", "sets a gradient stop"),
        blur("backdrop-blur-sm"),
        blur("backdrop-blur-xs"),
      ],
    },
  ],
});

css.run("no-raw-effect in a stylesheet", rule, {
  valid: [
    {
      name: "a themed @apply passes, and a declaration is no class",
      filename: "main.css",
      code: ".a { @apply backdrop-blur-(--dms-blur-veil) bg-(image:--dms-wash-info-image); backdrop-filter: blur(4px); }\n",
    },
    {
      name: "an @apply of the themed canvas images passes, and a declaration that reads one is no class",
      filename: "main.css",
      code: ".a { @apply bg-(image:--dms-canvas-layer) bg-(image:--dms-surface-ground-layer); background-image: var(--dms-canvas-glow); }\n",
    },
  ],
  invalid: [
    {
      name: "an @apply of a blur step and a gradient is refused",
      filename: "main.css",
      code: ".a { @apply backdrop-blur-sm bg-linear-to-r from-red-500; }\n",
      errors: [
        blur("backdrop-blur-sm"),
        gradient("bg-linear-to-r", "draws a gradient"),
        gradient("from-red-500", "sets a gradient stop"),
      ],
    },
  ],
});
