/**
 * The development Studio is development only: a production build of the DMS
 * frontend module reaches none of it, neither its cards nor its plugins,
 * while a development build does. A production build keeps the component
 * of the two pages a staging reads and comments with, since `studio.staging`
 * turns them on at run time, loaded only when shown; the header's STUDIO
 * button installs with the plugins that wait for the first paint, outside
 * the entry.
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
/** The entry a staging serves, which a production build keeps. */
const STAGING = /[^"'`\s]*\/entries\/mockups\/(MockupStaging)/g;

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
  "leaves the development Studio out of a production build, and keeps the staging's page component, loaded when shown (fails on registering a development entry outside the `import.meta.env.DEV` branch of `registerPlugins`, on importing a staging entry up front, or on registering the header button in the entry)",
  async () => {
    const production = await entryCode("production");
    expect(production.code).toContain("componentPrefix");
    expect(production.imports.filter((id) => MOCKUPS.test(id))).toEqual([]);
    expect(
      production.lazyImports
        .filter((id) => MOCKUPS.test(id))
        .map((id) => id.replace(STAGING, "$1"))
        .sort(),
    ).toEqual(["MockupStaging"]);
    expect(production.code.replace(STAGING, "")).not.toMatch(MOCKUPS);

    const development = await entryCode("development");
    expect(development.code).toMatch(/MockupCards/);
  },
  BUILD_TIMEOUT_MS,
);
