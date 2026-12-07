import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "vue/compiler-sfc";

/**
 * @typedef {import("vue/compiler-sfc").SFCTemplateBlock["ast"]} TemplateRoot
 * @typedef {NonNullable<TemplateRoot> | NonNullable<TemplateRoot>["children"][number]} TemplateNode
 * @typedef {{ name: string, file: string, slots: string[] | null }} PublicComponent
 */

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const LAYERS = join(ROOT, "layers");
const PUBLIC_FILE = /^[^/]+\/app\/components\/(?:.*\/)?([^/]+)\.vue$/;
const ELEMENT = 1;
const SLOT_TAG = 2;
const ATTRIBUTE = 6;
const DIRECTIVE = 7;
const SCRIPT_SLOT = /\bslots\.(\w+)/g;
const SCRIPT_DYNAMIC_SLOT = /\b(?:slots|\$slots)\[/;

/** Files `layer-components.ts` leaves out of its component glob. */
const UNREGISTERED = new Set([
  "dms-ui/app/components/form/components/ImagePresentation.vue",
]);

/**
 * The second names `layer-components.ts` registers some components under.
 *
 * @type {Readonly<Record<string, string>>}
 */
const ALIASES = {
  ActivityFeed: "ActivityFeedBlock",
  SectionPanel: "SectionBlock",
  FieldRow: "FieldRowBlock",
};

const SLOTS_FILE = join(
  LAYERS,
  "dms-ui/app/build/registry/publicComponents.generated.ts",
);
const TYPES_FILE = join(ROOT, "public-components.generated.d.ts");

/**
 * @param {string} name
 * @returns {string} `name` as `layer-components.ts` registers it: `notice-banner` is `NoticeBanner`.
 */
function pascalCase(name) {
  return name
    .split(/[./_-]+/)
    .filter(Boolean)
    .map((part) => `${part[0].toUpperCase()}${part.slice(1)}`)
    .join("");
}

/**
 * @param {string} directory
 * @returns {string[]} The `.vue` files under `directory`, outside `node_modules`.
 */
function vueFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === "node_modules") return [];
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return vueFiles(path);
    return entry.name.endsWith(".vue") ? [path] : [];
  });
}

/**
 * @param {TemplateNode} node
 * @returns {TemplateNode[]} The template nodes among the children of `node`, none for a leaf.
 */
function childrenOf(node) {
  if (!("children" in node) || !Array.isArray(node.children)) return [];
  return node.children.filter((child) => "type" in Object(child));
}

/**
 * @param {TemplateNode} node
 * @returns {(string | null)[]} The name of each `<slot>` under `node`: `default` when it has none, `null` when it is bound.
 */
function templateSlots(node) {
  const below = childrenOf(node).flatMap(templateSlots);
  if (node.type !== ELEMENT || node.tagType !== SLOT_TAG) return below;
  const bound = node.props.some(
    (prop) =>
      prop.type === DIRECTIVE &&
      prop.arg?.type === 4 &&
      prop.arg.content === "name",
  );
  const named = node.props.find(
    (prop) => prop.type === ATTRIBUTE && prop.name === "name",
  );
  const name =
    named?.type === ATTRIBUTE ? (named.value?.content ?? "default") : "default";
  return [bound ? null : name, ...below];
}

/**
 * The slots a component renders: each `<slot>` of its template and each
 * `slots.<name>` its script reads. `null` when one of them is named at run
 * time, so any name may be filled.
 *
 * @param {string} source
 * @param {string} file
 * @returns {string[] | null} The slot names, sorted, or `null`.
 */
function slotsOf(source, file) {
  const { descriptor, errors } = parse(source, { filename: file });
  if (errors.length) throw new Error(`Cannot parse ${file}: ${errors[0]}`);
  const script = [descriptor.script, descriptor.scriptSetup]
    .map((block) => block?.content ?? "")
    .join("\n");
  const names = [
    ...(descriptor.template?.ast ? templateSlots(descriptor.template.ast) : []),
    ...[...script.matchAll(SCRIPT_SLOT)].map((match) => match[1]),
  ];
  if (names.includes(null) || SCRIPT_DYNAMIC_SLOT.test(script)) return null;
  return [...new Set(names)].sort((left, right) => left.localeCompare(right));
}

/**
 * The name `layer-components.ts` registers a layer file under when it is a
 * public component: a `.vue` file under a layer's `app/components/`.
 *
 * @param {string} path An absolute path.
 * @returns {string | undefined} The registered name, or `undefined` when `path` is no public component.
 */
export function publicComponentName(path) {
  const file = relative(LAYERS, path).split(sep).join("/");
  const match = PUBLIC_FILE.exec(file);
  if (!match || UNREGISTERED.has(file)) return undefined;
  return `Dms${pascalCase(match[1])}`;
}

/**
 * Every public component of the DMS layers: each `.vue` file under a layer's
 * `app/components/`, under each name `layer-components.ts` registers it under, with
 * the slots it renders.
 *
 * @returns {PublicComponent[]} The public components, sorted by name.
 */
export function publicComponents() {
  return vueFiles(LAYERS)
    .map((path) => relative(LAYERS, path).split(sep).join("/"))
    .flatMap((file) => {
      const match = PUBLIC_FILE.exec(file);
      if (!match || UNREGISTERED.has(file)) return [];
      const base = pascalCase(match[1]);
      const slots = slotsOf(readFileSync(join(LAYERS, file), "utf8"), file);
      return [base, ALIASES[base]]
        .filter(Boolean)
        .map((name) => ({ name: `Dms${name}`, file, slots }));
    })
    .sort((left, right) => left.name.localeCompare(right.name));
}

/**
 * @param {PublicComponent[]} components
 * @returns {string} The module holding each public component's slots.
 */
function slotsModule(components) {
  const rows = components.map(
    ({ name, slots }) =>
      `  ${name}: ${slots ? `[${slots.map((slot) => JSON.stringify(slot)).join(", ")}]` : "null"},`,
  );
  return [
    "/**",
    " * The slots each public component renders, by registered name: what a",
    " * page may fill. `null` when the component names a slot at run time.",
    " * Written by `pnpm public-components`.",
    " */",
    "export const PUBLIC_COMPONENT_SLOTS = {",
    ...rows,
    "} as const satisfies Readonly<Record<string, readonly string[] | null>>;",
    "",
    "/** The registered name of a public component. */",
    "export type PublicComponentName = keyof typeof PUBLIC_COMPONENT_SLOTS;",
    "",
  ].join("\n");
}

/**
 * @param {PublicComponent[]} components
 * @returns {string} The declaration typing each public component's tag.
 */
function typesModule(components) {
  const rows = components.map(
    ({ name, file }) =>
      `    ${name}: (typeof import("./layers/${file}"))["default"];`,
  );
  return [
    "/**",
    " * The props and slots of each public component, typed for the templates",
    " * that render it by registered name. Written by `pnpm public-components`.",
    " */",
    "export {};",
    "",
    'declare module "vue" {',
    "  interface GlobalComponents {",
    ...rows,
    "  }",
    "}",
    "",
  ].join("\n");
}

/**
 * @returns {[string, string][]} Each generated file with the text it must hold.
 */
export function generatedFiles() {
  const components = publicComponents();
  return [
    [SLOTS_FILE, slotsModule(components)],
    [TYPES_FILE, typesModule(components)],
  ];
}

/** Throws when a generated file differs from what the layers declare. */
export function assertPublicComponentsGenerated() {
  for (const [file, text] of generatedFiles()) {
    if (!existsSync(file) || readFileSync(file, "utf8") !== text)
      throw new Error(
        `${relative(ROOT, file)} is out of date: run pnpm public-components`,
      );
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [file, text] of generatedFiles()) writeFileSync(file, text);
}
