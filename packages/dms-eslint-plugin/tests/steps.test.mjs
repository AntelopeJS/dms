import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { antelopeNuxtConfig } from "@antelopejs/tooling-configs/eslint";
import tsParser from "@typescript-eslint/parser";
import { ESLint, Linter } from "eslint";
import vueParser from "vue-eslint-parser";
import dms from "../src/index.mjs";

const VUE_OPTIONS = {
  parser: vueParser,
  parserOptions: {
    parser: tsParser,
    ecmaVersion: "latest",
    sourceType: "module",
  },
};

const linter = new Linter({ configType: "flat" });
const LINT_CONFIG = [
  { files: ["**/*.vue"], languageOptions: VUE_OPTIONS },
  ...dms.configs.recommended,
];

/**
 * @param {string} token
 * @returns {string} The first message the preset reports on `token`.
 */
function firstMessage(token) {
  const [message] = linter.verify(
    `<template><i class="${token}" /></template>`,
    LINT_CONFIG,
    {
      filename: "Card.vue",
    },
  );
  return message?.message ?? "";
}

const APPROVED = {
  "text-[%px]":
    "9.5 text-3xs, 10 text-3xs, 10.5 text-2xs, 11 text-2xs, 11.5 text-xs, 12 text-xs, 12.5 text-xs, 13 text-md, 13.5 text-sm, 14 text-sm, 15 text-sm, 16 text-base, 17 text-lg, 19 text-lg, 22 text-xl, 27 text-2xl, 28 text-3xl, 30 text-3xl",
  "text-[%]": "20PX text-xl, 15pt text-xl, calc(1REM_+_3pt) text-xl",
  "p-[%]": "12pt p-4, 16PX p-4, 1Rem p-4",
  "font-[%]":
    "450 font-medium, 500 font-medium, 550 font-semibold, 600 font-semibold, 650 font-semibold",
  "rounded-[%px]":
    "1 rounded-xs, 2 rounded-xs, 2.5 rounded-xs, 3 rounded-xs, 4 rounded-sm, 5 rounded-sm, 6 rounded-sm, 7 rounded-md, 8 rounded-md, 9 rounded-md, 10 rounded-lg, 12 rounded-lg, 14 rounded-xl, 16 rounded-xl, 18 rounded-xl",
  "leading-[%]":
    "1 leading-none, 1.1 leading-none, 1.2 leading-tight, 1.25 leading-tight, 1.3 leading-tight, 1.35 leading-snug, 1.4 leading-snug, 1.45 leading-normal, 1.5 leading-normal, 1.55 leading-normal, 1.6 leading-relaxed, 1.65 leading-relaxed, 16px leading-4, 19px leading-4.75, 20px leading-5, 24px leading-6, 26px leading-6.5, 28px leading-7",
};

for (const [pattern, pairs] of Object.entries(APPROVED))
  for (const pair of pairs.split(", ")) {
    const [value, step] = pair.split(" ");
    const token = pattern.replace("%", value);
    const message = firstMessage(token);
    assert.ok(
      message.startsWith(`Use ${step} (`),
      `${token} should suggest ${step} as the approved scale does, got: ${message}`,
    );
    assert.doesNotMatch(
      message.slice(0, message.indexOf(" instead of")),
      /\[/,
      `${token} must suggest a step, never an arbitrary value`,
    );
  }

const root = mkdtempSync(join(tmpdir(), "dms-eslint-plugin-"));
try {
  const eslint = new ESLint({
    cwd: root,
    overrideConfigFile: true,
    overrideConfig: await antelopeNuxtConfig().append(dms.configs.recommended),
  });
  const SOURCE = [
    "<template>",
    '  <div class="text-[13px] font-[650] rounded-[10px] shadow-[0_0_12px_red] bg-gray-100 p-[7px] w-(--brand)">',
    "    <button>Save</button>",
    "  </div>",
    "</template>",
  ].join("\n");
  /** @param {string} file @param {string} [source] @returns {Promise<string[]>} The design-system rules the preset reports on `file`. */
  const designRules = async (file, source = SOURCE) => {
    const [result] = await eslint.lintText(source, {
      filePath: join(root, file),
    });
    return [
      ...new Set(
        result.messages.flatMap((message) =>
          message.ruleId?.startsWith("dms/") ? [message.ruleId] : [],
        ),
      ),
    ].sort();
  };
  assert.deepEqual(
    await designRules("app/components/Card.vue"),
    [
      "dms/no-hard-colour",
      "dms/no-off-scale-radius",
      "dms/no-off-scale-spacing",
      "dms/no-off-scale-text",
      "dms/no-off-scale-typography",
      "dms/no-raw-control",
      "dms/no-raw-shadow",
      "dms/no-unknown-variable",
    ],
    "appended to antelopeNuxtConfig, the preset runs every design-system rule on a layer's component",
  );
  assert.deepEqual(
    await designRules("tests/Card.vue"),
    [],
    "the preset leaves test files alone",
  );
  const RECORD_DATA = 'export const BRAND_COLORS = ["#f59e0b", "#10b981"];\n';
  assert.deepEqual(
    await designRules("server/docs-fixtures/helio.ts", RECORD_DATA),
    [],
    "the preset leaves a layer's Nitro server folder alone: a hex there is record data, not styling",
  );
  assert.deepEqual(
    await designRules("app/utils/brand.ts", RECORD_DATA),
    ["dms/no-hard-colour"],
    "the same hex in the layer's app is a hard colour",
  );
  assert.deepEqual(
    await designRules("layers/dms-core/server/api/colours.ts", RECORD_DATA),
    [],
    "the preset leaves the Nitro server folder of each layer alone",
  );
  assert.deepEqual(
    await designRules(
      "app/components/x/server/P.vue",
      '<template><p style="color: #f59e0b" /></template>',
    ),
    ["dms/no-hard-colour"],
    "a folder named server inside app is client code, and a hex there is a hard colour",
  );
  /** @param {string} file @param {string} source @returns {Promise<string[]>} Every rule, and every fatal error, the whole config reports on `file`. */
  const everyRule = async (file, source) => {
    const [result] = await eslint.lintText(source, {
      filePath: join(root, file),
    });
    assert.deepEqual(
      result.messages.filter((message) => message.fatal),
      [],
      `${file} must lint without a fatal error`,
    );
    return [
      ...new Set(result.messages.map((message) => message.ruleId ?? "(none)")),
    ].sort((left, right) => left.localeCompare(right));
  };
  assert.deepEqual(
    await everyRule(
      "app/assets/css/main.css",
      ".a { color: #fff; padding: 7px; font-size: 13px; border-radius: 10px; font-weight: 650; box-shadow: 0 1px #000 }\n",
    ),
    [
      "dms/no-hard-colour",
      "dms/no-off-scale-radius",
      "dms/no-off-scale-spacing",
      "dms/no-off-scale-text",
      "dms/no-off-scale-typography",
      "dms/no-raw-shadow",
    ],
    "appended to antelopeNuxtConfig, the preset reads a stylesheet, and the JavaScript rules of the rest of the config neither crash nor report on it",
  );
  assert.deepEqual(
    await everyRule(
      "app/assets/css/clean.css",
      ".a { color: var(--ui-primary) }\n",
    ),
    [],
    "a stylesheet that reads the theme passes the whole config",
  );
  assert.deepEqual(
    (await everyRule("tests/assets/main.css", ".a { color: #fff }\n")).filter(
      (ruleId) => ruleId.startsWith("dms/"),
    ),
    [],
    "the preset leaves the stylesheets of tests alone",
  );
} finally {
  rmSync(root, { recursive: true, force: true });
}
