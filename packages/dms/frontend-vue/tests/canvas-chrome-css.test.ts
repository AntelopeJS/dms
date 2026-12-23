/**
 * The styles the canvas components share (`canvasChrome.css`) match by class,
 * whichever component a build compiles last: `@vitejs/plugin-vue` compiles a
 * `<style src>` as the last component that named the file declared its own
 * block of that index, scoped included.
 *
 * @packageDocumentation
 */
import { basename, resolve } from "node:path";
import vue from "@vitejs/plugin-vue";
import { build, type Plugin } from "vite";
import { describe, expect, it } from "vitest";
import { defined } from "./helpers/defined";

const FLOW_CANVAS = resolve(
  __dirname,
  "../layers/dms-ui/app/components/flow-canvas",
);
const COMPONENTS = ["CanvasToolbar.vue", "CanvasMinimap.vue"];
const BUILD_TIMEOUT_MS = 60_000;

/** Compiles `last` after the other component, and every style after both. */
function compileLast(last: string): Plugin[] {
  const compiled = new Map(
    COMPONENTS.map((name) => [name, Promise.withResolvers<undefined>()]),
  );
  const whenCompiled = (names: string[]) =>
    Promise.all(names.map((name) => defined(compiled.get(name)).promise));
  return [
    {
      name: "hold",
      enforce: "pre",
      async load(id) {
        if (id.includes("type=style")) await whenCompiled(COMPONENTS);
        if (basename(id) === last)
          await whenCompiled(COMPONENTS.filter((name) => name !== last));
      },
    },
    {
      name: "release",
      enforce: "post",
      transform(_code, id) {
        compiled.get(basename(id))?.resolve(undefined);
      },
    },
  ];
}

/** The styles of both components, compiled in that order. */
async function builtCss(last: string): Promise<string> {
  const result = await build({
    configFile: false,
    logLevel: "silent",
    plugins: [vue(), compileLast(last)],
    build: {
      write: false,
      minify: false,
      cssMinify: false,
      lib: {
        entry: COMPONENTS.map((name) => resolve(FLOW_CANVAS, name)),
        formats: ["es"],
      },
      rollupOptions: { external: (id) => !/\.(?:vue|css)/.test(id) },
    },
  });
  return [result]
    .flat()
    .flatMap((built) => ("output" in built ? built.output : []))
    .filter((file) => file.type === "asset" && file.fileName.endsWith(".css"))
    .map((file) => String("source" in file ? file.source : ""))
    .join("\n");
}

describe("the canvas chrome's styles", () => {
  it.each(COMPONENTS)(
    "match by class when %s compiles last",
    async (last) => {
      const css = await builtCss(last);
      const containers = css.match(/\.dms-canvas-container[^{]*\{/g) ?? [];
      expect(containers.length).toBeGreaterThan(0);
      expect(new Set(containers)).toEqual(new Set([".dms-canvas-container {"]));
    },
    BUILD_TIMEOUT_MS,
  );
});
