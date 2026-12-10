import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import {
  STYLESHEET,
  dirs,
  writeJson,
  color,
  design,
  serve,
  stylesheet,
  loadDesign,
  loadPublic,
  loadResolved,
  hmrMessages,
  useDesignProjects,
  fsUrl,
} from "./helpers/dms-design-server";

useDesignProjects();

it("puts the token a project sets in design/ into the layout's stylesheet, over the DMS default; a plugin that leaves main.css as written fails it", async () => {
  design({ ui: { bg: color("#123456") } });
  const css = await stylesheet(await serve());
  expect(css).toContain("--ui-bg: #123456;");
  expect(css.lastIndexOf("--ui-bg: #123456;")).toBeGreaterThan(
    css.lastIndexOf("--ui-bg: #ffffff;"),
  );
});

it("lets Tailwind, which runs before it in the dashboard, compile the design's palettes into classes; a plugin that fills main.css after Tailwind read it fails it", async () => {
  design({ color: { terracotta: { 500: color("#d96233") } } });
  writeFileSync(
    join(dirs.root, "page.html"),
    '<p class="bg-terracotta-500"></p>',
  );
  const css = await stylesheet(await serve());
  expect(css).toMatch(
    /\.bg-terracotta-500 \{\s*background-color: var\(--color-terracotta-500, #d96233\);/u,
  );
  expect(css).not.toContain("@theme");
});

it("gives a project without design/ the DMS default design system; a plugin that needs design/ fails it", async () => {
  const server = await serve();
  expect(await stylesheet(server)).toContain("--ui-bg: #ffffff;");
  const { atoms, settingSteps, ...loaded } = await loadDesign(server);
  expect(Object.keys(atoms)).toEqual(["button", "badge", "input", "card"]);
  expect(settingSteps.radius).toContain("full");
  expect(loaded).toEqual({
    uiColors: {
      primary: "dms",
      secondary: "violet",
      success: "emerald",
      info: "cyan",
      warning: "amber",
      error: "red",
      neutral: "neutral",
    },
    inputRoles: { assistant: "secondary" },
    ui: {},
    brand: {},
    preview: true,
  });
});

it("styles the atoms a project tunes in design/theme.json by their markers, outside the editor's chrome, with no ui to merge; a plugin that drops components fails it", async () => {
  design({}, { components: { button: { primary: { radius: "full" } } } });
  const server = await serve();
  expect((await loadDesign(server)).ui).toEqual({});
  expect(await stylesheet(server)).toMatch(
    /:is\(\.dms-atom--button, \[data-dms-atom~="button"\]\)\.dms-atom-color--primary:not\(\[data-dms-chrome\] \*\) \{\s*border-radius: calc\(infinity \* 1px\);/u,
  );
});

it("exports the resolved light and dark values with the project's tokens; a plugin that exports the DMS default only fails it", async () => {
  design({ ui: { bg: color("#123456") } });
  const resolved = await loadResolved(await serve());
  expect(resolved.light["--ui-bg"]).toBe("#123456");
  expect(resolved.dark["--ui-bg"]).toBe("#10151a");
});

it("exports the public variables and the --sketch-* aliases for sketches, a token the project flags public included, and follows an edit; a list taken from the Tailwind theme or the resolved values fails it", async () => {
  const flagged = (hex: string) =>
    color(hex, { "com.antelopejs.dms": { public: true } });
  design({ color: { brand: { 500: flagged("#d96233") } } });
  const server = await serve();
  const vocabulary = await loadPublic(server);
  expect(vocabulary.variables).toContain("--ui-primary");
  expect(vocabulary.variables).toContain("--color-brand-500");
  expect(vocabulary.variables).not.toContain("--color-dms-500");
  expect(vocabulary.variables).not.toContain("--ui-color-primary-500");
  expect(vocabulary.aliases["--sketch-accent"]).toBe("--ui-primary");
  await vi.waitFor(
    async () => {
      design({ color: { brand: { 600: flagged("#b8481f") } } });
      expect((await loadPublic(server)).variables).toContain(
        "--color-brand-600",
      );
    },
    { timeout: 10_000, interval: 500 },
  );
});

it("picks up a design/ created after the server started; a plugin that only watches a folder that exists at startup fails it", async () => {
  const server = await serve();
  expect(await stylesheet(server)).toContain("--ui-bg: #ffffff;");
  await vi.waitFor(
    async () => {
      design({ ui: { bg: color("#123456") } });
      expect(await stylesheet(server)).toContain("--ui-bg: #123456;");
    },
    { timeout: 10_000, interval: 500 },
  );
});

it("picks up a design/ deleted then created again while the server runs; a plugin whose watch ends with the folder it watched fails it", async () => {
  design({ ui: { bg: color("#123456") } });
  const server = await serve();
  expect(await stylesheet(server)).toContain("--ui-bg: #123456;");
  rmSync(join(dirs.project, "design"), { recursive: true });
  await vi.waitFor(
    async () => expect(await stylesheet(server)).toContain("--ui-bg: #ffffff;"),
    { timeout: 10_000, interval: 500 },
  );
  await vi.waitFor(
    async () => {
      design({ ui: { bg: color("#abcdef") } });
      expect(await stylesheet(server)).toContain("--ui-bg: #abcdef;");
    },
    { timeout: 10_000, interval: 500 },
  );
});

it("fails the stylesheet with every problem of design/, under its path; a plugin that falls back to the default in silence fails it", async () => {
  writeJson("design/theme.json", { roles: { primary: "Not A Palette" } });
  await expect(stylesheet(await serve())).rejects.toThrow(
    `${join(dirs.project, "design")} holds a design system the DMS cannot read:\ntheme.json roles.primary:`,
  );
});

it("hot-updates the stylesheet and sends dms:design-changed when a token changes; a plugin that waits for a reload fails it", async () => {
  design({ ui: { bg: color("#123456") } });
  const server = await serve();
  await stylesheet(server);
  const sent = await hmrMessages(server);
  await vi.waitFor(
    () => {
      design({ ui: { bg: color("#abcdef") } });
      expect(sent).toContainEqual({
        type: "custom",
        event: "dms:design-changed",
        data: { file: "tokens/light.tokens.json" },
      });
    },
    { timeout: 10_000, interval: 500 },
  );
  await vi.waitFor(() =>
    expect(
      sent.flatMap((message) =>
        (message.updates ?? []).map((update) => update.path),
      ),
    ).toContain(`${fsUrl(STYLESHEET)}?direct`),
  );
  expect(await stylesheet(server)).toContain("--ui-bg: #abcdef;");
});

it("sends dms:design-draft-changed with the mockup's name when a file of its design draft changes, and nothing for another mockup's folder; a plugin that sends only dms:design-changed leaves an open editor on its old draft", async () => {
  writeJson("mockups/demo/design-draft/theme.json", {});
  const server = await serve();
  await stylesheet(server);
  const sent = await hmrMessages(server);
  await vi.waitFor(
    () => {
      writeJson("mockups/demo/design-draft/theme.json", { at: Date.now() });
      expect(sent).toContainEqual({
        type: "custom",
        event: "dms:design-draft-changed",
        data: { mockup: "demo" },
      });
    },
    { timeout: 10_000, interval: 500 },
  );
  expect(sent).not.toContainEqual(
    expect.objectContaining({ event: "dms:design-changed" }),
  );
});
