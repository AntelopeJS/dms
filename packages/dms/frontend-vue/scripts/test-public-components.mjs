import assert from "node:assert/strict";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import {
  assertPublicComponentsGenerated,
  publicComponentName,
  publicComponents,
} from "./public-components.mjs";

const RULE = "dms-layers/no-public-component-import";
const eslint = new ESLint({
  cwd: fileURLToPath(new URL("..", import.meta.url)),
  ruleFilter: ({ ruleId }) => ruleId === RULE,
});

/**
 * @param {string} file A path under `layers/`.
 * @param {string} code
 * @returns {Promise<string[]>} Each report of the rule, as `line:messageId`.
 */
async function reports(file, code) {
  const [result] = await eslint.lintText(code, { filePath: `layers/${file}` });
  return (result?.messages ?? []).map(
    (message) => `${message.line}:${message.messageId ?? message.message}`,
  );
}

const BLOCK = "dms-ui/app/components/blocks/ProbeBlock.vue";
const vue = (/** @type {string} */ script, /** @type {string} */ template) =>
  `<script setup lang="ts">\n${script}\n</script>\n<template>\n${template}\n</template>\n`;

assert.deepEqual(
  await reports(
    BLOCK,
    vue(
      `import DmsCardPanel from "../card/CardPanel.vue";`,
      "<DmsCardPanel />",
    ),
  ),
  ["2:import"],
  "A relative path import of a public component is reported",
);
assert.deepEqual(
  await reports(
    "dms-layout/app/build/components/layout/ProbeCard.vue",
    vue(
      `import DmsIconWell from "#dms-ui/app/components/icon-well/IconWell.vue";`,
      "<DmsIconWell />",
    ),
  ),
  ["2:import"],
  "An aliased path import from another layer is reported",
);
assert.deepEqual(
  await reports(
    "dms-ui/app/build/composables/data-types/probeCells.ts",
    `import StatusPill from "../../../components/status-pill/StatusPill.vue";\nexport const pill = () => h(StatusPill);\n`,
  ),
  ["1:import"],
  "A path import in script code is reported, whatever its local name",
);
assert.deepEqual(
  await reports(
    "dms-ui/app/build/composables/data-types/probeDisplays.ts",
    [
      `export const image = () => import("../../../components/form/components/DisplayImage.vue");`,
      "export const card = () => import(`#dms-ui/app/components/card/CardPanel.vue`);",
      `export { default as DmsCardPanel } from "../../../components/card/CardPanel.vue";`,
      `export * from "../../../components/card/CardPanel.vue";`,
    ].join("\n"),
  ),
  ["1:import", "2:import", "3:import", "4:import"],
  "A dynamic import and a re-export of a public component are reported",
);
assert.deepEqual(
  await reports(
    "dms-ui/app/build/composables/data-types/probeDisplays.ts",
    [
      `export type { KeyValueItem } from "../../../components/key-value-list/KeyValueList.vue";`,
      `export const actions = () => import("../../components/blocks/BlockActions.vue");`,
      `export { cssLength } from "../../utils/renderSafety";`,
      `export const named = (path: string) => import(path);`,
    ].join("\n"),
  ),
  [],
  "A type re-export, a dynamic import of an internal part, another module and a computed path pass",
);
assert.deepEqual(
  await reports(
    BLOCK,
    vue(
      [
        `import type { KeyValueItem } from "../key-value-list/KeyValueList.vue";`,
        `import DmsBlockActions from "../../build/components/blocks/BlockActions.vue";`,
        `import ImagePresentation from "../form/components/ImagePresentation.vue";`,
      ].join("\n"),
      "<DmsBlockActions /><ImagePresentation />",
    ),
  ),
  [],
  "A type import, an internal part and a file the registry leaves out pass",
);
assert.deepEqual(
  await reports(
    BLOCK,
    vue(
      `import DmsCardPanel from "../card/CardPanel.vue";`,
      `<component :is="card ? DmsCardPanel : 'div'" />`,
    ),
  ),
  ["2:import", "5:isImported"],
  "An imported public component bound to :is is reported at both places",
);
assert.deepEqual(
  await reports(
    BLOCK,
    vue("", `<component :is="card ? DmsCardPanel : 'div'" />`),
  ),
  ["5:isUndefined"],
  "A Dms name :is reads without a binding renders nothing on the server: reported",
);
assert.deepEqual(
  await reports(
    BLOCK,
    vue(
      `const DmsLocal = publicComponent("DmsCardPanel");`,
      `<component :is="card ? 'DmsCardPanel' : 'div'" /><component :is="DmsLocal" /><component :is="item.DmsName" />`,
    ),
  ),
  [],
  "A registered name as a string, a setup binding and a property pass",
);

const LAYERS = fileURLToPath(new URL("../layers", import.meta.url));
assert.equal(
  publicComponentName(
    join(LAYERS, "dms-ui/app/components/notice-banner/notice-banner.vue"),
  ),
  "DmsNoticeBanner",
  "publicComponentName converts kebab-case component paths to DmsPascalCase",
);
assert.equal(
  publicComponentName(
    join(LAYERS, "dms-ui/app/components/form/components/ImagePresentation.vue"),
  ),
  undefined,
  "publicComponentName skips unregistered layer files",
);
assert.equal(
  publicComponentName(
    join(LAYERS, "dms-ui/app/build/components/blocks/BlockActions.vue"),
  ),
  undefined,
  "publicComponentName ignores internal build components",
);

const registered = new Set(publicComponents().map(({ name }) => name));
for (const expected of [
  "DmsActivityFeed",
  "DmsActivityFeedBlock",
  "DmsSectionPanel",
  "DmsSectionBlock",
  "DmsFieldRow",
  "DmsFieldRowBlock",
]) {
  assert.ok(registered.has(expected), `publicComponents includes ${expected}`);
}
assert.equal(
  registered.has("DmsImagePresentation"),
  false,
  "publicComponents excludes unregistered files",
);
assertPublicComponentsGenerated();
