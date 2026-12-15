/**
 * The faces of the dashboard: files of the build (named after their content,
 * cached for good), and only the one every page sets its text in preloaded.
 *
 * @packageDocumentation
 */
import { createApp } from "vue";
import { describe, expect, it, vi } from "vitest";
import { dmsAppContext } from "./fixtures/dmsAppContext";
import { defined } from "./helpers/defined";

interface HeadInput {
  link: Array<Record<string, string>>;
}

async function preloadedLinks(path: string): Promise<HeadInput["link"]> {
  const heads: HeadInput[] = [];
  vi.stubGlobal("defineDmsPlugin", <T>(setup: T) => setup);
  vi.stubGlobal("useHead", (input: HeadInput) => heads.push(input));
  vi.stubGlobal("useDmsRoute", () => ({ path }));
  vi.stubEnv("SSR", true);
  try {
    const { default: plugin } =
      await import("../layers/dms-layout/app/plugins/font-preload");
    await plugin(dmsAppContext(createApp({ render: () => null })));
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
  return heads.flatMap((head) => head.link);
}

describe("the dashboard fonts", () => {
  it("preloads the text face alone, by the build's own URL", async () => {
    const links = await preloadedLinks("/dashboard");
    expect(links).toHaveLength(1);
    expect(links[0]).toMatchObject({
      rel: "preload",
      as: "font",
      type: "font/woff2",
      crossorigin: "anonymous",
    });
    expect(defined(links[0]).href).toMatch(/Geist-Variable\.woff2$/);
    expect(defined(links[0]).href).not.toMatch(/^\/fonts\//);
  });

  it("preloads nothing on a /dms-preview frame, which sets its own font", async () => {
    expect(await preloadedLinks("/dms-preview")).toEqual([]);
  });
});
