import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { compileDesign, dmsDefaultDesign } from "@antelopejs/dms-design";
import { build, type Rollup } from "vite";
import type { DmsVitePluginEntry } from "#dms/frontend-build";

type VitePlugin = Extract<DmsVitePluginEntry, { name: string }>;

const MODULE = "virtual:dms-customer-file";
const RESOLVED = `\0${MODULE}`;
const LAYERS = fileURLToPath(new URL("../layers", import.meta.url));
const ENTRY = `${LAYERS}/dms-ui/app/build/customer-file/viewer/main.ts`;

const LOGOS = `${LAYERS}/dms-layout/public/images/antelope-logo`;

const TAILWIND_STEPS = [
  ["--spacing", "0.25rem"],
  ["--tracking-widest", "0.1em"],
] as const;

const VARIABLE = /var\((--[\w-]+)/gu;

async function bundled() {
  const built = await build({
    configFile: false,
    root: LAYERS,
    publicDir: false,
    logLevel: "warn",
    mode: "production",
    define: {
      "process.env.NODE_ENV": JSON.stringify("production"),
      __VUE_OPTIONS_API__: "false",
      __VUE_PROD_DEVTOOLS__: "false",
      __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: "false",
    },
    build: {
      write: false,
      lib: { entry: ENTRY, formats: ["iife"], name: "customerFile" },
    },
  });
  const outputs = [built]
    .flat()
    .flatMap((result) => ("output" in result ? result.output : []));
  const chunk = outputs.find(
    (output): output is Rollup.OutputChunk => output.type === "chunk",
  );
  const sheet = outputs.find(
    (output): output is Rollup.OutputAsset =>
      output.type === "asset" && output.fileName.endsWith(".css"),
  );
  if (!chunk || !sheet) {
    throw new Error(
      `${ENTRY} did not build into one script and one stylesheet`,
    );
  }
  return { chunk, css: String(sheet.source) };
}

async function pictureUrl(name: string): Promise<string> {
  const svg = await readFile(`${LOGOS}/${name}.svg`, "base64");
  return `data:image/svg+xml;base64,${svg}`;
}

/** The DMS default's value of each token `code` names, the stylesheet's and the script's: the dot grid's colour is a token its script writes. */
function defaultTokens(code: string): string {
  const dms = dmsDefaultDesign();
  const values = new Map([
    ...Object.entries(compileDesign(dms.sources, dms).resolved.light),
    ...TAILWIND_STEPS,
  ]);
  const names = new Set([...code.matchAll(VARIABLE)].map(([, name]) => name));
  const declarations = [...names].flatMap((name) => {
    const value = name && values.get(name);
    return value ? [`${name}:${value}`] : [];
  });
  return `:root{${declarations.join(";")}}`;
}

const policyHash = (code: string) =>
  `'sha256-${createHash("sha256").update(code).digest("base64")}'`;

/**
 * `virtual:dms-customer-file`: the viewer of the HTML file a customer opens,
 * `{ script, style, scriptHash, styleHash, icon }`. The file runs on its own, with
 * nothing of the dashboard, so its code is bundled apart, whatever design
 * system the project has: its colours and its font are the DMS default's, and
 * its logo and icon the product's.
 */
export function customerFileViewer(): VitePlugin {
  return {
    name: "dms-customer-file-viewer",
    resolveId: (id) => (id === MODULE ? RESOLVED : undefined),
    async load(id) {
      if (id !== RESOLVED) return undefined;
      const { chunk, css } = await bundled();
      for (const file of chunk.moduleIds) {
        if (file.startsWith(LAYERS)) this.addWatchFile(file);
      }
      const logo = `.cf-logo{background-image:url("${await pictureUrl("light")}")}`;
      const style = `${defaultTokens(css + chunk.code)}${css}${logo}`;
      return `export default ${JSON.stringify({
        script: chunk.code,
        style,
        scriptHash: policyHash(chunk.code),
        styleHash: policyHash(style),
        icon: await pictureUrl("icon"),
      })};\n`;
    },
  };
}
