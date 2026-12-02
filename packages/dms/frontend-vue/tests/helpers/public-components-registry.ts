import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";
import { publicComponents } from "../../scripts/public-components.mjs";

const LAYERS = join(__dirname, "../../layers");
const QUERY = /[?#].*$/;
const TEMPLATE_NAME = /<(Dms[A-Z]\w*)|["'](Dms[A-Z]\w*)["']/g;
const SCRIPT_NAME = /publicComponent\(\s*["'](Dms[A-Z]\w*)["']\s*\)/g;
const SOURCE = /\.(?:vue|ts)$/;

/**
 * The runtime registers every public component of the DMS layers, and a
 * layer component renders one by its registered name. A unit test mounts a
 * component without the runtime, so this plugin stands in for it: each
 * layer module imports the public components it names, and resolves each
 * name through the registry first, then falls back to that import. A test
 * registers a replacement, or a stub on its app, and the module renders it,
 * as a project's replacement reaches it at run time.
 */
export function publicComponentsRegistry(): Plugin {
  const files = new Map(
    publicComponents().map(({ name, file }) => [name, join(LAYERS, file)]),
  );
  return {
    name: "dms-test-public-components",
    enforce: "post",
    transform(code, id) {
      const path = id.replace(QUERY, "");
      if (path !== id || !path.startsWith(LAYERS) || !SOURCE.test(path))
        return undefined;
      const isVue = path.endsWith(".vue");
      const source = readFileSync(path, "utf8");
      const named = [
        ...(isVue ? source.matchAll(TEMPLATE_NAME) : []),
        ...source.matchAll(SCRIPT_NAME),
      ].map((match) => match[1] ?? match[2]);
      const children = [...new Set(named)].filter((name) => files.has(name));
      if (children.length === 0) return undefined;
      const local = (name: string) => `__pc${children.indexOf(name)}`;
      const pick = (name: string) =>
        `(__pcResolve(${JSON.stringify(name)}) ?? ${local(name)})`;
      const head = [
        'import { resolveDmsComponent as __pcResolve } from "#dms/frontend-module";',
        'import { getCurrentInstance as __pcInstance } from "vue";',
        ...children.map(
          (name) =>
            `import ${local(name)} from ${JSON.stringify(files.get(name))};`,
        ),
      ];
      const body = code.replace(SCRIPT_NAME, (call, name: string) =>
        children.includes(name) ? pick(name) : call,
      );
      const tail = isVue
        ? [
            "_sfc_main.components = Object.assign({}, _sfc_main.components);",
            ...children.map(
              (name) =>
                `Object.defineProperty(_sfc_main.components, ${JSON.stringify(name)}, { get: () => (__pcInstance()?.appContext.components[${JSON.stringify(name)}] ? undefined : ${pick(name)}), enumerable: true });`,
            ),
          ]
        : [];
      return { code: [...head, body, ...tail].join("\n"), map: null };
    },
  };
}
