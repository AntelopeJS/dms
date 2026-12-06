import assert from "node:assert/strict";
import { Linter, RuleTester } from "eslint";
import dms from "../src/index.mjs";
import {
  RADIUS,
  SPACING,
  TEXT,
  TYPE,
  VUE_OPTIONS,
  typescript,
  use,
  vue,
} from "./helpers.mjs";

const MAIL_SPACING =
  "spacing comes from the spacing scale, a whole number of pixels";
const EMAIL_FILE = "app/emails/EmailX.vue";
const css = new RuleTester({ plugins: { dms }, language: "dms/css" });

/**
 * @param {string} name
 * @param {string} style The `style` attribute of a paragraph of an e-mail template.
 * @returns {import("./helpers.mjs").ValidCase} A template in an `emails` folder.
 */
const mail = (name, style) => ({
  name,
  filename: EMAIL_FILE,
  code: `<template><p style="${style}" /></template>`,
});

/**
 * @param {string} name
 * @param {string} style
 * @param {string[]} messages
 * @returns {import("./helpers.mjs").InvalidCase} A template in an `emails` folder that reports `messages`.
 */
const mailFails = (name, style, messages) => ({
  ...mail(name, style),
  errors: messages.map((message) => ({ message })),
});

/**
 * @param {string} name
 * @param {string} style
 * @param {string[]} messages
 * @returns {import("./helpers.mjs").InvalidCase} A template outside any e-mail that reports `messages`.
 */
const pageFails = (name, style, messages) => ({
  name,
  filename: "Card.vue",
  code: `<template><p style="${style}" /></template>`,
  errors: messages.map((message) => ({ message })),
});

/**
 * @param {string} step
 * @param {string} reason
 * @returns {string} The message of a variable an e-mail reads.
 */
const dropped = (name, advice) =>
  `'${name}' is a CSS variable, which mail clients drop: ${advice} in this e-mail.`;
const GENERIC = "write the step's value, such as 13px,";
const STEPS =
  "0 1px 0 (shadow-xs), 0 1px 2px (shadow-sm), 0 1px 2px, 0 4px 12px (shadow-md), 0 1px 2px, 0 12px 32px (shadow-lg), 0 1px 2px, 0 24px 64px (shadow-xl), 2px 0 0 (shadow-edge) or -2px 0 0 (shadow-edge-end)";
const rawShadow = (/** @type {string} */ quoted) =>
  `'${quoted}' draws a raw shadow: write a shadow step out with its colour, ${STEPS}.`;

for (const [rule, valid] of /** @type {const} */ ([
  ["no-off-scale-text", "font-size: 13px; font-size: 0.8125rem"],
  [
    "no-off-scale-typography",
    "font-weight: 600; line-height: 1.5; line-height: 20px; letter-spacing: 0.025em",
  ],
  ["no-off-scale-radius", "border-radius: 8px; border-radius: 10.67px"],
  ["no-off-scale-spacing", "padding: 12px 24px; margin: 0 0 16px"],
  ["no-raw-shadow", "box-shadow: 0 1px 2px rgba(0,0,0,.06)"],
])) {
  vue.run(
    `${rule} in an e-mail file that is marked by its folder, a component, an import or a setting`,
    dms.rules[rule],
    {
      valid: [
        mail("a file in an emails folder takes the concrete step", valid),
        {
          name: "a .vue that renders a vue-email component takes the concrete step",
          filename: "Card.vue",
          code: `<template><EHtml><p style="${valid}" /></EHtml></template>`,
        },
        {
          name: "a .vue that renders a kebab-case vue-email component takes the concrete step",
          filename: "Card.vue",
          code: `<template><e-html><p style="${valid}" /></e-html></template>`,
        },
        {
          name: "a .vue that imports @vue-email/components takes the concrete step",
          filename: "Card.vue",
          code: `<script setup lang="ts">\nimport { EBody } from "@vue-email/components";\n</script>\n<template><p style="${valid}" /></template>`,
        },
        {
          name: "a file marked by settings.dms.email takes the concrete step",
          filename: "Card.vue",
          code: `<template><p style="${valid}" /></template>`,
          settings: { dms: { email: true } },
        },
      ],
      invalid: [],
    },
  );
}

typescript.run(
  "e-mail files written in a script",
  dms.rules["no-off-scale-text"],
  {
    valid: [
      {
        name: "a script that imports @vue-email/components takes a concrete text size",
        filename: "render.ts",
        code: 'import { EHtml } from "@vue-email/components";\nexport const style = { style: { fontSize: "13px" } };\n',
      },
      {
        name: "a script that requires vue-email takes a concrete text size",
        filename: "render.ts",
        code: 'const { render } = require("vue-email");\nel.style.fontSize = "13px";\n',
      },
    ],
    invalid: [
      {
        name: "a script that merely names an e-mail keeps the variable form",
        filename: "render.ts",
        code: 'const email = "a@b.c";\nexport const style = { style: { fontSize: "13px" } };\n',
        errors: [
          { message: use("var(--text-md) (13 px)", "fontSize: 13px", TEXT) },
        ],
      },
      {
        name: "a script that imports a package that only starts with vue-email keeps the variable form",
        filename: "render.ts",
        code: 'import x from "vue-email-preview-tools";\nexport const style = { style: { fontSize: "13px" } };\n',
        errors: [
          { message: use("var(--text-md) (13 px)", "fontSize: 13px", TEXT) },
        ],
      },
    ],
  },
);

vue.run(
  "a file that is no e-mail keeps the variable form",
  dms.rules["no-off-scale-text"],
  {
    valid: [],
    invalid: [
      pageFails(
        "a concrete text size outside an e-mail names the variable",
        "font-size: 13px",
        [use("var(--text-md) (13 px)", "font-size: 13px", TEXT)],
      ),
      {
        name: "a folder named emails-list is no emails folder",
        filename: "components/emails-list/Foo.vue",
        code: '<template><p style="font-size: 13px" /></template>',
        errors: [
          { message: use("var(--text-md) (13 px)", "font-size: 13px", TEXT) },
        ],
      },
      {
        name: "a file that only mentions e-mail is no e-mail",
        filename: "Card.vue",
        code: '<template><p class="email-body" title="email" style="font-size: 13px" /></template>',
        errors: [
          { message: use("var(--text-md) (13 px)", "font-size: 13px", TEXT) },
        ],
      },
      {
        name: "a component whose name merely starts with E is no vue-email component",
        filename: "Card.vue",
        code: '<template><EmailBody><EHtmlish style="font-size: 13px" /></EmailBody></template>',
        errors: [
          { message: use("var(--text-md) (13 px)", "font-size: 13px", TEXT) },
        ],
      },
      {
        name: "settings.dms.email set to anything but true is no mark",
        filename: "Card.vue",
        code: '<template><p style="font-size: 13px" /></template>',
        settings: { dms: { email: "yes" } },
        errors: [
          { message: use("var(--text-md) (13 px)", "font-size: 13px", TEXT) },
        ],
      },
    ],
  },
);

vue.run(
  "the text, type and bound style of an e-mail",
  dms.rules["no-off-scale-typography"],
  {
    valid: [
      {
        name: "a :style object of concrete steps passes",
        filename: EMAIL_FILE,
        code: "<template><p :style=\"{ fontSize: '14px', lineHeight: '1.625' }\" /></template>",
      },
    ],
    invalid: [
      mailFails(
        "a line height off the ratios names the nearest ratio, not a variable",
        "line-height: 1.6",
        [use("1.625 (leading-relaxed)", "line-height: 1.6", TYPE)],
      ),
      mailFails(
        "a weight off the steps names the nearest weight",
        "font-weight: 700",
        [use("600 (font-weight-semibold)", "font-weight: 700", TYPE)],
      ),
      mailFails(
        "a letter spacing in px lists the steps in em, not as variables",
        "letter-spacing: 6px",
        [
          "'letter-spacing: 6px' is off the type scale: use -0.05em, -0.025em, 0em, 0.025em, 0.05em or 0.1em.",
        ],
      ),
      mailFails(
        "a line height in px that is no whole pixel keeps naming its pixels",
        "line-height: 20.4px",
        [use("20px", "line-height: 20.4px", TYPE)],
      ),
      pageFails(
        "a concrete weight outside an e-mail names the variable",
        "font-weight: 600",
        [use("var(--font-weight-semibold) (600)", "font-weight: 600", TYPE)],
      ),
    ],
  },
);

vue.run("the text size of an e-mail", dms.rules["no-off-scale-text"], {
  valid: [],
  invalid: [
    mailFails(
      "a size off the scale names the nearest step in px",
      "font-size: 15px",
      [use("14px (text-sm)", "font-size: 15px", TEXT)],
    ),
    mailFails(
      "a size under the smallest step names it in px once",
      "font-size: 8px",
      [
        "'font-size: 8px' is under the smallest text step: use 10px, or add a step to the type scale in design/.",
      ],
    ),
    mailFails(
      "a size in rem that is no step names the step in px",
      "font-size: 0.9rem",
      [use("14px (text-sm)", "font-size: 0.9rem", TEXT)],
    ),
  ],
});

vue.run("the radius of an e-mail", dms.rules["no-off-scale-radius"], {
  valid: [],
  invalid: [
    mailFails(
      "a radius no step has names the nearest step in px",
      "border-radius: 13px",
      [use("10.67px (radius-lg)", "border-radius: 13px", RADIUS)],
    ),
    mailFails(
      "a shorthand names each corner's step in px",
      "border-radius: 13px 8px",
      [`Use 10.67px for 13px in 'border-radius: 13px 8px': ${RADIUS}.`],
    ),
    pageFails(
      "a radius outside an e-mail names the variable",
      "border-radius: 8px",
      [use("var(--radius-md) (8 px)", "border-radius: 8px", RADIUS)],
    ),
  ],
});

vue.run("the spacing of an e-mail", dms.rules["no-off-scale-spacing"], {
  valid: [
    mail(
      "a negative whole pixel margin and a rem length pass",
      "margin: -8px 0 0.5rem",
    ),
  ],
  invalid: [
    mailFails(
      "a length off the pixel grid names the nearest pixel, not --spacing",
      "padding: 13.5px",
      [use("14px", "padding: 13.5px", MAIL_SPACING)],
    ),
    mailFails(
      "a shorthand names each off length in px",
      "padding: 7.4px 12px",
      [`Use 7px for 7.4px in 'padding: 7.4px 12px': ${MAIL_SPACING}.`],
    ),
    pageFails(
      "a pixel length outside an e-mail names the variable",
      "padding: 12px",
      [use("calc(var(--spacing) * 3) (12 px)", "padding: 12px", SPACING)],
    ),
  ],
});

vue.run("the shadow of an e-mail", dms.rules["no-raw-shadow"], {
  valid: [
    mail(
      "every step's geometry passes with any colour, a missing blur and spread counting as 0",
      "box-shadow: 0 1px #000; box-shadow: 0 1px 0 0 #eee; box-shadow: 0 1px 2px 0 rgba(0,0,0,.1); box-shadow: 0 1px 2px #000, 0 4px 12px #000; box-shadow: 0px 1px 2px #000, 0px 12px 32px #000; box-shadow: 0 1px 2px #000, 0 24px 64px #000; box-shadow: 2px 0 0 #000; box-shadow: -2px 0 0 #000",
    ),
    mail(
      "a halo of a step's width, a none and a zero shadow pass",
      "box-shadow: 0 0 0 4px #ddd; box-shadow: 0 0 0 3px #ddd; box-shadow: none; box-shadow: 0 0 0 0 #000",
    ),
    mail(
      "a variable shadow is left to the variable rule",
      "box-shadow: var(--x)",
    ),
  ],
  invalid: [
    mailFails(
      "a shadow no step has lists the steps written out, not variables",
      "box-shadow: 0 2px 5px #000",
      [rawShadow("box-shadow: 0 2px 5px #000")],
    ),
    mailFails(
      "a shadow with the first layer of a step and no second is no step",
      "box-shadow: 0 1px 2px #000, 0 5px 12px #000",
      [rawShadow("box-shadow: 0 1px 2px #000, 0 5px 12px #000")],
    ),
    mailFails(
      "a step's layers in the other order are no step",
      "box-shadow: 0 4px 12px #000, 0 1px 2px #000",
      [rawShadow("box-shadow: 0 4px 12px #000, 0 1px 2px #000")],
    ),
    mailFails(
      "an inset shadow of a step's geometry is no step",
      "box-shadow: inset 0 1px 2px #000",
      [rawShadow("box-shadow: inset 0 1px 2px #000")],
    ),
    mailFails(
      "a halo of a width no step has is no step",
      "box-shadow: 0 0 0 2px #ddd",
      [rawShadow("box-shadow: 0 0 0 2px #ddd")],
    ),
    mailFails(
      "a shadow in em has no px geometry to compare",
      "box-shadow: 0 0.1em 0.2em #000",
      [rawShadow("box-shadow: 0 0.1em 0.2em #000")],
    ),
    mailFails(
      "a text shadow has no e-mail step",
      "text-shadow: 0 1px 2px #000",
      [
        "'text-shadow: 0 1px 2px #000' draws a raw shadow: an e-mail has no text-shadow step.",
      ],
    ),
    pageFails(
      "a shadow outside an e-mail keeps naming the variables",
      "box-shadow: 0 2px 5px #000",
      [
        "'box-shadow: 0 2px 5px #000' draws a raw shadow: use var(--shadow-xs), var(--shadow-sm), var(--shadow-md), var(--shadow-lg), var(--shadow-halo-sm), var(--shadow-halo), var(--shadow-halo-lg), var(--shadow-halo-xl), var(--shadow-glow), var(--shadow-edge), var(--shadow-edge-end), var(--dms-shadow-card) or var(--dms-shadow-pop).",
      ],
    ),
  ],
});

vue.run("the variables an e-mail reads", dms.rules["no-unknown-variable"], {
  valid: [
    mail("a style with no variable passes", "font-size: 13px; padding: 12px"),
    {
      name: "outside an e-mail a variable of the design still passes",
      filename: "Card.vue",
      code: '<template><p style="font-size: var(--text-md)" /></template>',
    },
  ],
  invalid: [
    mailFails(
      "a calc over --spacing names its px",
      "line-height: calc(var(--spacing) * 5)",
      [dropped("--spacing", "write 20px for calc(var(--spacing) * 5)")],
    ),
    mailFails(
      "a negative calc over --spacing keeps its sign",
      "margin-top: calc(var(--spacing) * -1.75)",
      [dropped("--spacing", "write -7px for calc(var(--spacing) * -1.75)")],
    ),
    mailFails(
      "a variable of the design is reported, naming its px",
      "font-size: var(--text-md)",
      [dropped("--text-md", "write 13px for --text-md")],
    ),
    mailFails(
      "a radius variable names its px",
      "border-radius: var(--radius-lg)",
      [dropped("--radius-lg", "write 10.67px for --radius-lg")],
    ),
    mailFails(
      "a weight variable names its number",
      "font-weight: var(--font-weight-medium)",
      [dropped("--font-weight-medium", "write 500 for --font-weight-medium")],
    ),
    mailFails(
      "a theme variable has no step value to name",
      "color: var(--ui-primary)",
      [dropped("--ui-primary", GENERIC)],
    ),
    mailFails(
      "a bare --spacing has no calc to name",
      "padding: var(--spacing)",
      [dropped("--spacing", GENERIC)],
    ),
    {
      name: "a variable the e-mail declares itself, a class that reads it and the class shorthand of a design variable are reported",
      filename: EMAIL_FILE,
      code: '<template><p class="[--x:3rem] h-(--x) bg-(--ui-primary)" /></template>',
      errors: [
        { message: dropped("--x", GENERIC) },
        { message: dropped("--ui-primary", GENERIC) },
      ],
    },
    {
      name: "a variable the settings list is reported in an e-mail",
      filename: "Card.vue",
      code: '<template><p style="margin: var(--vf-gap)" /></template>',
      settings: { dms: { email: true, variables: ["--vf-*"] } },
      errors: [{ message: dropped("--vf-gap", GENERIC) }],
    },
  ],
});

vue.run(
  "an e-mail's value that reads a variable",
  dms.rules["no-off-scale-text"],
  {
    valid: [
      mail(
        "a size that reads a variable is left to the variable rule",
        "font-size: var(--text-md)",
      ),
    ],
    invalid: [],
  },
);

css.run("an e-mail stylesheet", dms.rules["no-off-scale-text"], {
  valid: [
    {
      name: "a stylesheet in an emails folder takes the concrete step",
      filename: "app/emails/mail.css",
      code: ".a { font-size: 13px; }\n",
    },
  ],
  invalid: [
    {
      name: "a stylesheet in an emails folder names the nearest step in px",
      filename: "app/emails/mail.css",
      code: ".a { font-size: 15px; }\n",
      errors: [{ message: use("14px (text-sm)", "font-size: 15px", TEXT) }],
    },
    {
      name: "a stylesheet elsewhere names the variable",
      filename: "app/assets/main.css",
      code: ".a { font-size: 13px; }\n",
      errors: [
        { message: use("var(--text-md) (13 px)", "font-size: 13px", TEXT) },
      ],
    },
  ],
});

css.run(
  "the variables an e-mail stylesheet reads",
  dms.rules["no-unknown-variable"],
  {
    valid: [],
    invalid: [
      {
        name: "a stylesheet in an emails folder reports a variable it declares itself",
        filename: "app/emails/mail.css",
        code: ":root { --gap: 4px }\n.a { margin: var(--gap); }\n",
        errors: [{ message: dropped("--gap", GENERIC) }],
      },
    ],
  },
);

{
  const linter = new Linter({ configType: "flat" });
  /** @type {import("eslint").Linter.Config[]} */
  const configs = [
    {
      files: ["**/*.vue"],
      plugins: { dms },
      languageOptions: VUE_OPTIONS,
      settings: { dms: { variables: ["--vf-*"] } },
      rules: {
        "dms/no-off-scale-text": "error",
        "dms/no-unknown-variable": "error",
      },
    },
    { files: ["server/mail/**"], settings: { dms: { email: true } } },
  ];
  const code =
    '<template><p style="font-size: 13px; margin: var(--vf-gap)" /></template>';
  assert.deepEqual(
    linter
      .verify(code, configs, { filename: "server/mail/Welcome.vue" })
      .map(({ message }) => message),
    [dropped("--vf-gap", GENERIC)],
    "flat config merges settings.dms.email with settings.dms.variables: a file the second object matches is an e-mail, whose concrete text size passes and whose listed variable is reported; a merge that replaces settings loses one of them",
  );
  assert.deepEqual(
    linter
      .verify(code, configs, { filename: "app/Card.vue" })
      .map(({ message }) => message),
    [use("var(--text-md) (13 px)", "font-size: 13px", TEXT)],
    "a file the second object does not match is no e-mail, and the variable the first object lists passes",
  );
}
