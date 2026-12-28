import assert from "node:assert/strict";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const frontend = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const root = resolve(frontend, "../../..");
const scratch = mkdtempSync(join(tmpdir(), "frontend-autoimport-tests-"));
const pkg = join(scratch, "packages/dms/frontend-vue");
const app = "layers/dms-core/app";

/**
 * @typedef {{
 *   (id: "vite"): typeof import("vite");
 *   (id: "@vitejs/plugin-vue"): typeof import("@vitejs/plugin-vue");
 *   (id: "vue"): typeof import("vue");
 *   (id: "vue/server-renderer"): typeof import("vue/server-renderer");
 *   (id: "unplugin-auto-import/vite"): typeof import("unplugin-auto-import/vite").default;
 * }} TestDependencies
 */

/** @type {(from: string) => TestDependencies} */
const requireFrom = createRequire;
const load = requireFrom(import.meta.url);
const { createServer } = load("vite");
const vue = load("@vitejs/plugin-vue").default;
const { createSSRApp } = load("vue");
const { renderToString } = load("vue/server-renderer");
const autoImport = load("unplugin-auto-import/vite");

/**
 * @param {string} file
 * @param {string} text
 */
function write(file, text) {
  const target = join(pkg, file);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
  return target;
}

function run() {
  return spawnSync(
    process.execPath,
    [join(pkg, "scripts/check-autoimport-boundaries.mjs")],
    { encoding: "utf8", timeout: 30000 },
  );
}

/**
 * @param {unknown} value
 * @returns {value is import("vue").Component} Whether `value` is a Vue component.
 */
function isComponent(value) {
  return value instanceof Object;
}

/**
 * @param {string} file
 * @param {(loaded: Record<string, unknown>) => unknown} verify
 * @param {import("vite").PluginOption[]} plugins
 */
async function viteControl(file, verify, plugins) {
  const server = await createServer({
    root: pkg,
    configFile: false,
    plugins,
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, watch: null },
  });
  try {
    await verify(await server.ssrLoadModule("/" + file));
  } finally {
    await server.close();
  }
}

try {
  mkdirSync(join(pkg, "scripts"), { recursive: true });
  symlinkSync(join(frontend, "node_modules"), join(pkg, "node_modules"));
  symlinkSync(join(root, "node_modules"), join(scratch, "node_modules"));
  mkdirSync(join(scratch, ".dependency-cruiser"));
  cpSync(
    join(root, ".dependency-cruiser/frontend.cjs"),
    join(scratch, ".dependency-cruiser/frontend.cjs"),
  );
  cpSync(
    join(frontend, "scripts/check-autoimport-boundaries.mjs"),
    join(pkg, "scripts/check-autoimport-boundaries.mjs"),
  );
  write("package.json", '{"type":"module"}');
  write(
    "dms.frontend.build.ts",
    'build.registerAutoImports(["layers/*/app/composables", "layers/*/app/utils", "layers/*/app/types"]);',
  );
  write(
    "layer-components.ts",
    'import { buildComponents } from "./layers/dms-layout/app/entries/component-registry"; const COMPONENT_PREFIX = "Dms"; const components = { ...import.meta.glob("./layers/*/app/components/**/*.vue"), ...buildComponents };',
  );
  write(
    "layers/dms-layout/app/entries/component-registry.ts",
    'const components = import.meta.glob("../build/components/**/*.vue"); export const buildComponents = Object.fromEntries(Object.entries(components));',
  );
  write(
    "layers/dms-layout/app/build/components/DashboardHeader.vue",
    "<template><header /></template>",
  );
  write(
    "layers/dms-ui/app/components/Entry.vue",
    "<template><div /></template>",
  );
  assert.equal(run().status, 0, "allowed template owner control");
  write(
    "layers/dms-ui/app/components/Entry.vue",
    "<template><DmsDashboardHeader /></template>",
  );
  await viteControl(
    "layers/dms-ui/app/components/Entry.vue",
    async (actual) => {
      assert.ok(isComponent(actual.default), "entry default is a component");
      const app = createSSRApp(actual.default);
      app.component("DmsDashboardHeader", {
        template: "<header>CONTROL_OK</header>",
      });
      assert.match(await renderToString(app), /<header>CONTROL_OK<\/header>/);
    },
    [vue()],
  );
  const templateResult = run();
  assert.equal(templateResult.status, 1, templateResult.stderr);
  assert.match(templateResult.stderr, /DmsDashboardHeader/);
  console.log("PASS reject UI DmsDashboardHeader template owner");
  write(
    "layers/dms-ui/app/components/Entry.vue",
    "<script setup>const DmsDashboardHeader = {};</script><template><DmsDashboardHeader /></template>",
  );
  assert.equal(run().status, 0, "locally bound template component");
  write(
    "layers/dms-ui/app/components/_Card.vue",
    "<template><div /></template>",
  );
  const separatorResult = run();
  assert.equal(
    separatorResult.status,
    0,
    `a file name that starts with a separator: ${separatorResult.stderr}`,
  );
  rmSync(join(pkg, "layers"), { recursive: true, force: true });
  mkdirSync(join(pkg, app), { recursive: true });
  write(
    "layer-components.ts",
    'const COMPONENT_PREFIX = "Dms"; const components = import.meta.glob("./layers/*/app/components/**/*.vue");',
  );
  write(
    "layers/dms-layout/app/composables/useHigher.ts",
    "export const useHigher = () => 1;",
  );
  write(`${app}/entry.ts`, "export const value = useHigher();");
  await viteControl(
    `${app}/entry.ts`,
    (actual) => assert.equal(actual.value, 1),
    [
      autoImport({
        dirs: [join(pkg, "layers/*/app/composables/**")],
        dts: false,
      }),
    ],
  );
  const autoResult = run();
  assert.equal(autoResult.status, 1, autoResult.stderr);
  assert.match(autoResult.stderr, /useHigher/);
  console.log("PASS reject generated auto-import owner");
  write(`${app}/entry.ts`, "export const value = { useHigher };");
  const shorthandResult = run();
  assert.equal(shorthandResult.status, 1, "auto-import read as a shorthand");
  assert.match(shorthandResult.stderr, /useHigher/);
  write(
    `${app}/entry.ts`,
    "const useHigher = 1; export const value = { useHigher };",
  );
  assert.equal(run().status, 0, "locally bound shorthand");
  console.log("PASS reject shorthand auto-import owner");
  rmSync(join(pkg, app, "entry.ts"));
  for (const template of [
    "<p>{{ useHigher() }}</p>",
    '<p :title="useHigher()" />',
    '<p @click="useHigher() as number" />',
  ]) {
    write(`${app}/Entry.vue`, `<template>${template}</template>`);
    const expressionResult = run();
    assert.equal(expressionResult.status, 1, `auto-import in ${template}`);
    assert.match(expressionResult.stderr, /useHigher/);
  }
  for (const source of [
    '<template><p v-for="useHigher in 3">{{ useHigher }}</p></template>',
    '<template><Row v-slot="{ useHigher }">{{ useHigher }}</Row></template>',
    "<script setup>const useHigher = 1;</script><template>{{ useHigher }}</template>",
  ]) {
    write(`${app}/Entry.vue`, source);
    assert.equal(run().status, 0, `locally bound in ${source}`);
  }
  console.log("PASS reject template expression auto-import owner");
  rmSync(join(pkg, "layers"), { recursive: true, force: true });
  mkdirSync(join(pkg, app), { recursive: true });
  write(
    "layers/dms-ui/app/composables/useShared.ts",
    "export const useShared = () => 1;",
  );
  write(
    "layers/dms-layout/app/composables/useShared.ts",
    'export * from "../../../dms-ui/app/composables/useShared";',
  );
  assert.equal(run().status, 0, "relative star re-export resolves");
  write(
    "layers/dms-layout/app/composables/useShared.ts",
    'export * from "#dms-ui/app/composables/useShared";',
  );
  const aliasResult = run();
  assert.equal(aliasResult.status, 1, aliasResult.stderr);
  assert.match(aliasResult.stderr, /FAIL auto-import scan .*#dms-ui/);
  console.log("PASS reject unresolvable star re-export");
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
