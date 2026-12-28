import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RuleTester } from "eslint";
import dms, { variablesDeclaredIn } from "../src/index.mjs";
import { VUE_OPTIONS, fails, passes } from "./helpers.mjs";

/**
 * @param {string} name
 * @returns {string} The message of an unknown variable.
 */
const unknown = (name) =>
  `'${name}' is no variable of the design: use a token such as --ui-primary, or add it to design/.`;

const vue = new RuleTester({ languageOptions: VUE_OPTIONS });
const css = new RuleTester({ plugins: { dms }, language: "dms/css" });
const rule = dms.rules["no-unknown-variable"];

vue.run("no-unknown-variable in a template", rule, {
  valid: [
    passes(
      "a variable of the design, of Nuxt UI, of Tailwind, a --tw- and a --reka- variable pass in every class form",
      '<div class="bg-(--ui-primary) text-(length:--text-md) bg-[var(--ui-bg-elevated)] [color:var(--ui-text-muted)] shadow-[var(--dms-shadow-card),var(--dms-shadow-pop)] ring-(--ui-chart-1) p-(--spacing) text-[color:var(--tw-ring-color)] rounded-[var(--radius-md)] bg-(--ui-color-neutral-100)/50 w-(--reka-popper-anchor-width)" />',
    ),
    passes(
      "a variable the file declares passes, in a class, a style and a bound style",
      "<div class=\"[--row:3rem] h-(--row)\" style=\"--gap: 4px; margin: var(--gap)\" :style=\"{ '--col': '2rem', width: 'var(--col)' }\" />",
    ),
    {
      name: "a variable the settings list passes, by name and by prefix",
      filename: "Card.vue",
      code: '<template><div class="w-(--vf-node-width) h-(--my-token) bg-[var(--vf-x)]" /></template>',
      settings: { dms: { variables: ["--vf-*", "--my-token"] } },
    },
    passes(
      "a string with no variable passes",
      '<p class="text-md" title="--x" />',
    ),
  ],
  invalid: [
    {
      name: "a template literal with no interpolation names a whole variable",
      filename: "Card.vue",
      code: '<script setup lang="ts">\nconst tone = `var(--missing)`;\nconst cut = (n: number) => `var(--missing-${n}) var(--other)`;\n</script>',
      errors: [
        { message: unknown("--missing"), line: 2, column: 19, endColumn: 28 },
        { message: unknown("--other"), line: 3, column: 53, endColumn: 60 },
      ],
    },
    fails(
      "each class form that reads a variable the design does not name reports it",
      '<div class="bg-(--brand) text-(length:--tiny) bg-[var(--accent)] [color:var(--ink)] shadow-[var(--a),var(--b)] ring-(--ring)/50" />',
      [
        unknown("--brand"),
        unknown("--tiny"),
        unknown("--accent"),
        unknown("--ink"),
        unknown("--a"),
        unknown("--b"),
        unknown("--ring"),
      ],
    ),
    fails(
      "a near miss, a prefix that is not --tw- and a library prefix the settings do not list report",
      '<div class="bg-(--ui-primry) bg-(--twx-foo) w-(--vf-node-width)" />',
      [
        unknown("--ui-primry"),
        unknown("--twx-foo"),
        unknown("--vf-node-width"),
      ],
    ),
    {
      ...fails(
        "the report sits on the variable name",
        '<div\n  class="p-2 bg-(--brand)"\n  style="margin: var(--gap); --other: 1px"\n  :style="{ width: \'var(--col)\' }"\n/>',
        [],
      ),
      errors: [
        { message: unknown("--brand"), line: 2, column: 18, endColumn: 25 },
        { message: unknown("--gap"), line: 3, column: 22, endColumn: 27 },
        { message: unknown("--col"), line: 4, column: 25, endColumn: 30 },
      ],
    },
  ],
});

css.run("no-unknown-variable in a stylesheet", rule, {
  valid: [
    {
      name: "a variable the stylesheet declares, in any rule, passes",
      filename: "main.css",
      code: ":root { --gap: 4px }\n.a { margin: var(--gap); padding: var(--ui-primary, var(--gap)) }\n",
    },
    {
      name: "a variable of the design passes in a nested rule and an at-rule",
      filename: "main.css",
      code: "@layer dms { .a { &:hover { color: var(--ui-primary) } } }\n",
    },
  ],
  invalid: [
    {
      name: "a variable no declaration names reports at its name, also as a fallback",
      filename: "main.css",
      code: ".a {\n  color: var(--ink, var(--ui-primary));\n  margin: var(--gap);\n}\n",
      errors: [
        { message: unknown("--ink"), line: 2, column: 14, endColumn: 19 },
        { message: unknown("--gap"), line: 3, column: 15, endColumn: 20 },
      ],
    },
    {
      name: "an @apply class reports its unknown variable",
      filename: "main.css",
      code: ".a { @apply bg-(--brand); }\n",
      errors: [
        { message: unknown("--brand"), line: 1, column: 17, endColumn: 24 },
      ],
    },
  ],
});

vue.run("no-unknown-variable in a style block", rule, {
  valid: [],
  invalid: [
    {
      name: "a style block reads the variables the template declares only through the file text",
      filename: "Card.vue",
      code: '<template><div style="--gap: 4px" /></template>\n<style>\n.a { margin: var(--gap); padding: var(--pad) }\n</style>\n',
      errors: [
        { message: unknown("--pad"), line: 3, column: 39, endColumn: 44 },
      ],
    },
  ],
});

const layer = mkdtempSync(join(tmpdir(), "dms-eslint-plugin-variables-"));
try {
  mkdirSync(join(layer, "app", "assets"), { recursive: true });
  mkdirSync(join(layer, "node_modules", "lib"), { recursive: true });
  writeFileSync(
    join(layer, "app", "assets", "main.css"),
    ":root { --gap: 4px; }\n",
  );
  writeFileSync(
    join(layer, "app", "Card.vue"),
    "<template><div :style=\"{ '--col': '2rem' }\" /></template>\n",
  );
  writeFileSync(
    join(layer, "app", "drag.ts"),
    'el.style.setProperty("--row", "3rem");\n',
  );
  writeFileSync(
    join(layer, "node_modules", "lib", "x.css"),
    ":root { --vendor: 0; }\n",
  );
  writeFileSync(join(layer, "README.md"), "`--doc: 0`\n");
  mkdirSync(join(layer, "public", "pdf.js"), { recursive: true });
  symlinkSync(join(layer, "missing"), join(layer, "app", "gone.css"));
  assert.deepEqual(
    variablesDeclaredIn(layer),
    ["--col", "--gap", "--row"],
    "a layer's declared variables come from its stylesheets, components and scripts; a scan that reads node_modules or prose adds names no source declares, and one that reads a folder or a dangling link named like a source throws",
  );
  writeFileSync(join(layer, "app", "rule.css"), "-".repeat(150_000));
  const started = performance.now();
  variablesDeclaredIn(layer);
  assert.ok(
    performance.now() - started < 5000,
    "a line of 150,000 hyphens is read in time linear in its length; a scan that starts a name again at each hyphen takes minutes",
  );
} finally {
  rmSync(layer, { recursive: true, force: true });
}

css.run("a registered variable is declared", rule, {
  valid: [
    {
      name: "@property declares its variable; a scan that wants a colon after the name reports each read of it",
      filename: "main.css",
      code: '@property --turn { syntax: "<angle>"; initial-value: 0deg; inherits: false }\n.a { rotate: var(--turn) }',
    },
  ],
  invalid: [
    {
      name: "a variable that is only read is not declared; a scan that takes any name for a declaration passes it",
      filename: "main.css",
      code: ".a { transition-property: --turn; rotate: var(--turn) }",
      errors: [{ message: unknown("--turn") }],
    },
    {
      name: "a modifier class before a pseudo-class declares nothing; a scan that finds a name inside a word passes the variable",
      filename: "main.css",
      code: ".btn--turn:hover { rotate: var(--turn) }",
      errors: [{ message: unknown("--turn") }],
    },
  ],
});
