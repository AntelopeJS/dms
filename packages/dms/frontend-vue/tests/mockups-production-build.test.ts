/**
 * The development Studio is development only: a production build of the DMS
 * frontend module reaches none of it, neither its cards nor its plugins,
 * while a development build does. A production build keeps the header's
 * STUDIO button and the two pages a staging reads and comments with, since
 * `studio.staging` turns them on at run time, each loaded only when shown.
 *
 * @packageDocumentation
 */
import { resolve } from "node:path";
import { build, type Rollup } from "vite";
import { afterEach, expect, it, vi } from "vitest";

const ROOT = resolve(__dirname, "..");
const ENTRY = resolve(ROOT, "dms.frontend.ts");
const BUILD_TIMEOUT_MS = 60_000;
const MOCKUPS =
  /entries\/mockups\/|build\/mockups\/|MockupCards|mockup-store-installer|studio-toaster|studio-return/;
/** The entries a staging serves, which a production build keeps. */
const STAGING =
  /[^"'`\s]*\/entries\/mockups\/(header-action|MockupStagingList|MockupStagingViewer)/g;

/**
 * The module entry alone, every import left external: what stays is what the
 * build keeps of `dms.frontend.ts` once `import.meta.env.DEV` is replaced.
 */
async function entryCode(nodeEnv: "production" | "development") {
  vi.stubEnv("NODE_ENV", nodeEnv);
  const result = await build({
    configFile: false,
    root: ROOT,
    logLevel: "silent",
    mode: nodeEnv,
    build: {
      write: false,
      minify: false,
      rollupOptions: {
        input: ENTRY,
        preserveEntrySignatures: "strict",
        external: (_id, importer) => importer !== undefined,
      },
    },
  });
  const outputs = Array.isArray(result)
    ? result
    : "output" in result
      ? [result]
      : [];
  const entry = outputs
    .flatMap(({ output }) => output)
    .find(
      (item): item is Rollup.OutputChunk =>
        item.type === "chunk" && item.isEntry,
    );
  return {
    code: entry?.code ?? "",
    imports: entry?.imports ?? [],
    lazyImports: entry?.dynamicImports ?? [],
  };
}

afterEach(() => vi.unstubAllEnvs());

it(
  "leaves the development Studio out of a production build, and keeps the staging's button and pages, each loaded when shown (fails on registering a development entry outside the `import.meta.env.DEV` branch of `registerPlugins`, or on importing a staging entry up front)",
  async () => {
    const production = await entryCode("production");
    expect(production.code).toContain("componentPrefix");
    expect(production.imports.filter((id) => MOCKUPS.test(id))).toEqual([]);
    expect(
      production.lazyImports
        .filter((id) => MOCKUPS.test(id))
        .map((id) => id.replace(STAGING, "$1"))
        .sort(),
    ).toEqual(["MockupStagingList", "MockupStagingViewer", "header-action"]);
    expect(production.code.replace(STAGING, "")).not.toMatch(MOCKUPS);

    const development = await entryCode("development");
    expect(development.code).toMatch(/MockupCards/);
  },
  BUILD_TIMEOUT_MS,
);
