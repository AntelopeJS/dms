/**
 * The faces of the dashboard: files of the build (named after their content,
 * cached for good), only the one every page sets its text in preloaded, and
 * a font of the device at its width until it lands.
 *
 * @packageDocumentation
 */
import baseTokens from "@antelopejs/dms-design/dms-default/tokens/base.tokens.json";
import lightTokens from "@antelopejs/dms-design/dms-default/tokens/light.tokens.json";
import { createApp } from "vue";
import { describe, expect, it, vi } from "vitest";
import { dmsAppContext } from "./fixtures/dmsAppContext";
import { defined } from "./helpers/defined";

interface HeadInput {
  link: Array<Record<string, string>>;
  style: Array<{ innerHTML: string }>;
}

async function serverHeads(path: string): Promise<HeadInput[]> {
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
  return heads;
}

describe("the dashboard fonts", () => {
  it("preloads the text face alone, by the build's own URL", async () => {
    const links = (await serverHeads("/dashboard")).flatMap(({ link }) => link);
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

  it("declares the families the DMS default's stacks name right after Geist and Geist Mono, from fonts of the device alone (fails when a token and the rules name two families, so its text waits in an unscaled font)", async () => {
    const css = (await serverHeads("/dashboard"))
      .flatMap(({ style }) => style)
      .map(({ innerHTML }) => innerHTML)
      .join("");
    const families = [...css.matchAll(/font-family:"([^"]+)"/gu)].map(
      ([, family]) => family,
    );
    for (const { font } of [baseTokens, lightTokens]) {
      const [text, textFallback] = font.sans.$value;
      const [mono, monoFallback] = font.mono.$value;
      expect([text, mono]).toEqual(["Geist", "Geist Mono"]);
      expect(new Set(families)).toEqual(new Set([textFallback, monoFallback]));
    }
    expect(css).not.toContain("url(");
  });

  it("stands in for Geist and Geist Mono on the text both have (fails when a face has no unicode-range, so it draws ⌘, Greek or Ĳ, which one of them lacks, for good)", async () => {
    const css = (await serverHeads("/dashboard"))
      .flatMap(({ style }) => style)
      .map(({ innerHTML }) => innerHTML)
      .join("");
    const faces = css.match(/@font-face\{[^}]*\}/gu) ?? [];
    expect(faces.length).toBeGreaterThan(0);
    for (const face of faces) {
      const range = defined(/unicode-range:([^;}]+)/u.exec(face)?.[1]);
      const spans = range.split(",").map((span) => {
        const [from, to = from] = span.slice(2).split("-");
        return [
          Number.parseInt(defined(from), 16),
          Number.parseInt(defined(to), 16),
        ];
      });
      const drawn = ["A", "é", "’", "Ł", "€", "Ĳ", "⌘", "α", "✓"].filter(
        (character) => {
          const code = defined(character.codePointAt(0));
          return spans.some(
            ([from, to]) => defined(from) <= code && code <= defined(to),
          );
        },
      );
      expect(drawn.join("")).toBe("Aé’Ł€");
    }
  });

  it("adds nothing to a /dms-preview frame, which sets its own font", async () => {
    expect(await serverHeads("/dms-preview")).toEqual([]);
  });
});
