import { RuleTester } from "eslint";
import dms from "../src/index.mjs";
import {
  RADIUS,
  SPACING,
  TEXT,
  THEME_VARIABLE,
  TYPE,
  VUE_OPTIONS,
  hardColour,
  use,
  vue,
} from "./helpers.mjs";

/**
 * @typedef {import("eslint").RuleTester.ValidTestCase} ValidCase
 * @typedef {import("eslint").RuleTester.InvalidTestCase} InvalidCase
 */

const css = new RuleTester({ plugins: { dms }, language: "dms/css" });

/**
 * @param {string} name
 * @param {string} code
 * @returns {ValidCase} A stylesheet that passes.
 */
const sheetPasses = (name, code) => ({ name, filename: "main.css", code });

/**
 * @param {string} name
 * @param {string} code
 * @param {{ message: string, line: number, column: number, endColumn: number }[]} errors
 * @returns {InvalidCase} A stylesheet that reports `errors`.
 */
const sheetFails = (name, code, errors) => ({
  name,
  filename: "main.css",
  code,
  errors,
});

css.run("no-hard-colour in a stylesheet", dms.rules["no-hard-colour"], {
  valid: [
    sheetPasses(
      "variables, keywords, a mask and a comment pass",
      "/* a { color: #fff } */\n.a { color: var(--ui-primary); background: transparent; mask-image: linear-gradient(black, transparent); fill: currentColor; border: 1px solid var(--ui-border) }\n",
    ),
    sheetPasses(
      "a data url with a semicolon and quotes is one value",
      ".a { --icon: url(\"data:image/svg+xml,%3Csvg fill='red'%3E%3C/svg%3E\"); background: url(data:image/png;base64,AAAA) }\n",
    ),
  ],
  invalid: [
    sheetFails(
      "a colour reports on its value, at line and column, inside a nested rule and an at-rule",
      ".a {\n  color: #fff;\n  &:hover { background: red }\n}\n@media (min-width: 640px) {\n  .b { border: 1px solid navy !important }\n}\n",
      [
        { message: hardColour("#fff"), line: 2, column: 10, endColumn: 14 },
        { message: hardColour("red"), line: 3, column: 25, endColumn: 28 },
        { message: hardColour("navy"), line: 6, column: 26, endColumn: 30 },
      ],
    ),
    sheetFails(
      "an @apply class names its theme token, at the class",
      ".a {\n  @apply bg-white text-sm !important;\n}\n",
      [
        {
          message: use("bg-default", "bg-white", "colours come from the theme"),
          line: 2,
          column: 10,
          endColumn: 18,
        },
      ],
    ),
  ],
});

css.run("every scale in a stylesheet", dms.rules["no-off-scale-text"], {
  valid: [
    sheetPasses(
      "a size in em, a variable and a custom property declaration pass",
      ':root[data-scale="large"] { font-size: 112.5% }\n.a { font-size: 0.9em; font-size: var(--text-md) }\n',
    ),
  ],
  invalid: [
    sheetFails(
      "a size reports on its value",
      ".a {\n  font-size: 13px;\n}\n.b { @apply text-[11px]; }\n",
      [
        {
          message: use("var(--text-md) (13 px)", "font-size: 13px", TEXT),
          line: 2,
          column: 14,
          endColumn: 18,
        },
        {
          message: use("text-2xs (11 px)", "text-[11px]", TEXT),
          line: 4,
          column: 13,
          endColumn: 24,
        },
      ],
    ),
    sheetFails(
      "the size of a font shorthand reports on the size alone",
      ".a {\n  font: 450 14.5px var(--font-mono);\n}\n",
      [
        {
          message: `Use var(--text-sm) (14 px) for 14.5px in 'font: 450 14.5px var(--font-mono)': ${TEXT}.`,
          line: 2,
          column: 13,
          endColumn: 19,
        },
      ],
    ),
  ],
});

css.run(
  "no-off-scale-spacing in a stylesheet",
  dms.rules["no-off-scale-spacing"],
  {
    valid: [
      sheetPasses(
        "zero, auto, a variable and a relative length pass",
        ".a { padding: 0; margin: 0 auto; gap: var(--x); padding-left: 1em }\n",
      ),
    ],
    invalid: [
      sheetFails(
        "a shorthand reports once, on its whole value",
        ".a {\n  padding: 7px 12px;\n}\n",
        [
          {
            message: `Use calc(var(--spacing) * 1.75) for 7px and calc(var(--spacing) * 3) for 12px in 'padding: 7px 12px': ${SPACING}.`,
            line: 2,
            column: 12,
            endColumn: 20,
          },
        ],
      ),
    ],
  },
);

css.run(
  "no-off-scale-radius in a stylesheet",
  dms.rules["no-off-scale-radius"],
  {
    valid: [],
    invalid: [
      sheetFails(
        "a radius in rem reports in a keyframe",
        "@keyframes pulse {\n  to { border-radius: 0.5rem }\n}\n",
        [
          {
            message: use(
              "var(--radius-md) (8 px)",
              "border-radius: 0.5rem",
              RADIUS,
            ),
            line: 2,
            column: 23,
            endColumn: 29,
          },
        ],
      ),
    ],
  },
);

const styleBlock = new RuleTester({ languageOptions: VUE_OPTIONS });

styleBlock.run("no-hard-colour in a style block", dms.rules["no-hard-colour"], {
  valid: [
    {
      name: "a style block in SCSS is not read",
      filename: "Card.vue",
      code: '<template><p /></template>\n<style lang="scss">\n.a { color: red }\n</style>\n',
    },
    {
      name: "a variable and a mask in a style block pass",
      filename: "Card.vue",
      code: "<template><p /></template>\n<style scoped>\n.a { color: var(--ui-primary); mask-image: linear-gradient(#000, transparent) }\n</style>\n",
    },
  ],
  invalid: [
    {
      name: "a colour in a style block reports at its line and column, in the second block too",
      filename: "Card.vue",
      code: "<template><p /></template>\n<style scoped>\n.a {\n  color: #fff;\n}\n</style>\n<style>\n.b { background: red }\n</style>\n",
      errors: [
        { message: hardColour("#fff"), line: 4, column: 10, endColumn: 14 },
        { message: hardColour("red"), line: 8, column: 18, endColumn: 21 },
      ],
    },
  ],
});

styleBlock.run(
  "no-off-scale-typography in a style block",
  dms.rules["no-off-scale-typography"],
  {
    valid: [],
    invalid: [
      {
        name: "the line height of a font shorthand reports on itself, a slash apart",
        filename: "Card.vue",
        code: "<template><p /></template>\n<style>\n.a { font: 13px / 1.3 var(--font-sans) }\n</style>\n",
        errors: [
          {
            message: `Use var(--leading-tight) (1.25) for 1.3 in 'font: 13px / 1.3 var(--font-sans)': ${TYPE}.`,
            line: 3,
            column: 19,
            endColumn: 22,
          },
        ],
      },
    ],
  },
);

styleBlock.run(
  "no-off-scale-spacing in a style block",
  dms.rules["no-off-scale-spacing"],
  {
    valid: [],
    invalid: [
      {
        name: "a declaration and an @apply class report in a style block with no template",
        filename: "Card.vue",
        code: "<style>\n.a { padding: 7px }\n.b { @apply p-[7px] m-2; }\n</style>\n",
        errors: [
          {
            message: use(
              "calc(var(--spacing) * 1.75) (7 px)",
              "padding: 7px",
              SPACING,
            ),
            line: 2,
            column: 15,
            endColumn: 18,
          },
          {
            message: use("p-1.75 (7 px)", "p-[7px]", SPACING),
            line: 3,
            column: 13,
            endColumn: 20,
          },
        ],
      },
    ],
  },
);

vue.run(
  "no-hard-colour does not read a style block twice",
  dms.rules["no-hard-colour"],
  {
    valid: [],
    invalid: [
      {
        name: "a class and a style block of one file report once each",
        filename: "Card.vue",
        code: '<template><p class="bg-gray-100" /></template>\n<style>\n.a { color: red }\n</style>\n',
        errors: [
          {
            message: use(
              "bg-(--ui-color-neutral-100)",
              "bg-gray-100",
              "colours come from the theme roles, here neutral",
            ),
          },
          { message: `'red' hard-codes a colour: ${THEME_VARIABLE}` },
        ],
      },
    ],
  },
);

css.run(
  "no-off-scale-typography in a stylesheet",
  dms.rules["no-off-scale-typography"],
  {
    valid: [
      sheetPasses(
        "a font face declares a weight range, which is no weight to measure",
        '@font-face {\n  font-family: "Geist";\n  font-weight: 100 900;\n  src: url("../fonts/Geist.woff2") format("woff2");\n}\n@property --x { syntax: "<color>"; initial-value: #fff; inherits: false }\n',
      ),
      sheetPasses(
        "a line height of 1 is leading-none's own value",
        ".a { line-height: 1 }\n",
      ),
    ],
    invalid: [
      sheetFails(
        "the same weight outside a font face reports",
        "@font-face { font-weight: 100 900 }\n.a { font-weight: 650 }\n",
        [
          {
            message: use(
              "var(--font-weight-semibold) (600)",
              "font-weight: 650",
              TYPE,
            ),
            line: 2,
            column: 19,
            endColumn: 22,
          },
        ],
      ),
    ],
  },
);
