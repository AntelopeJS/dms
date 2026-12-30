import assert from "node:assert/strict";
import { Linter } from "eslint";
import dms from "../src/index.mjs";
import { TEXT, VUE_OPTIONS, css, fails, use, vue } from "./helpers.mjs";
import {
  EMAIL_FILE,
  mail,
  mailFails,
  dropped,
  GENERIC,
} from "./helpers/email.mjs";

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
      "a bare --spacing names one step, not 13px",
      "padding: var(--spacing)",
      [dropped("--spacing", "write 4px for --spacing")],
    ),
    mailFails(
      "a bare --spacing after a calc is not read as that calc",
      "padding: calc(var(--spacing) * 2) var(--spacing)",
      [
        dropped("--spacing", "write 8px for calc(var(--spacing) * 2)"),
        dropped("--spacing", "write 4px for --spacing"),
      ],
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

{
  const linter = new Linter({ configType: "flat", cwd: "/home/u/emails/shop" });
  /** @type {import("eslint").Linter.Config[]} */
  const configs = [
    {
      files: ["**/*.vue"],
      plugins: { dms },
      languageOptions: VUE_OPTIONS,
      rules: { "dms/no-off-scale-text": "error" },
    },
  ];
  const code = '<template><p style="font-size: 13px" /></template>';
  assert.deepEqual(
    linter
      .verify(code, configs, { filename: "/home/u/emails/shop/app/Card.vue" })
      .map(({ message }) => message),
    [use("var(--text-md) (13 px)", "font-size: 13px", TEXT)],
    "an emails folder above the working directory marks no file: a check on the absolute path makes every file of a project cloned under it an e-mail",
  );
}

const HARD_COLOUR =
  "hard-codes a colour: use a light colour of the design that virtual:dms-design/resolved gives, since a mail client reads no theme variable.";

vue.run("the colours of an e-mail", dms.rules["no-hard-colour"], {
  valid: [],
  invalid: [
    mailFails(
      "a style colour names the resolved design, not a variable",
      "color: #333",
      [`'#333' ${HARD_COLOUR}`],
    ),
    {
      name: "a script colour names the resolved design, not a variable",
      filename: EMAIL_FILE,
      code: '<script setup lang="ts">\nconst ink = "#e5e7eb";\n</script>',
      errors: [{ message: `'#e5e7eb' ${HARD_COLOUR}` }],
    },
    fails(
      "a style colour outside an e-mail still names a theme variable",
      '<p style="color: #333" />',
      [
        "'#333' hard-codes a colour: use a theme variable such as var(--ui-primary), var(--ui-bg-elevated), var(--ui-text-muted) or var(--ui-chart-1).",
      ],
    ),
  ],
});
