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
  loadSettings,
  loadIntoClientGraph,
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
  const { atoms, settingSteps, settingChoices, presets } =
    await loadSettings(server);
  expect(Object.keys(atoms)).toEqual([
    "button",
    "badge",
    "input",
    "card",
    "label",
    "sidebar",
    "nav",
    "iconWell",
    "surface",
    "chart",
    "canvas",
  ]);
  expect(settingSteps.radius).toContain("full");
  expect(presets).toEqual([
    "clean",
    "editorial",
    "brutalist",
    "pastel",
    "terminal",
    "glass",
  ]);
  expect(settingChoices).toEqual({
    layout: ["flush", "floating"],
    active: ["tinted", "solid", "outline"],
    corners: ["rounded", "circle", "square"],
    border: ["thin", "thick", "none"],
    cardShadow: ["soft", "none", "hard", "diffuse", "glow"],
    controlShadow: ["soft", "none", "hard", "diffuse", "glow"],
    translucency: ["opaque", "frosted", "glass"],
    blur: ["none", "sm", "md", "lg", "xl"],
    barRadius: ["default", "none", "xs", "sm", "md", "lg", "xl", "2xl", "full"],
    legendMarker: ["square", "circle"],
    grid: ["solid", "dashed", "none"],
    seriesFill: ["flat", "gradient", "outlined", "hatched"],
    donutThickness: ["regular", "thin", "thick"],
    lineWidth: ["regular", "thin", "thick"],
    labelFont: ["label", "data"],
    backdrop: ["glow", "none", "wash", "aurora"],
    primaryFill: ["solid", "gradient", "glow"],
  });
  expect(await loadDesign(server)).toEqual({
    uiColors: {
      primary: "dms",
      secondary: "violet",
      success: "emerald",
      info: "cyan",
      warning: "amber",
      error: "red",
      neutral: "neutral",
    },
    colorModes: ["light", "dark"],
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
    /:is\(\.dms-atom--button, \[data-dms-atom~="button"\]\)\.dms-atom-color--primary:not\(:is\(\[data-dms-chrome\], \[data-dms-design-surface\]\) \*\) \{\s*border-radius: calc\(infinity \* 1px\);/u,
  );
});

it("draws a .dms-card from the border width and the shadow variables, which the surface settings of design/theme.json set and the default gives today's values; a stylesheet that keeps the fixed thin border or the card token, or a design whose choice never reaches the variables, fails it", async () => {
  const card = (css: string) => /\.dms-card \{[^}]*\}/u.exec(css)?.[0] ?? "";
  const server = await serve();
  const fallback = await stylesheet(server);
  expect(card(fallback)).toContain(
    "border: var(--dms-card-border-width) solid var(--ui-border);",
  );
  expect(card(fallback)).toContain("box-shadow: var(--dms-card-shadow);");
  expect(fallback).toContain(
    "--dms-card-border-width: var(--border-width-thin);",
  );
  expect(fallback).toContain("--dms-card-shadow: var(--dms-shadow-card);");
  design(
    {},
    {
      components: { surface: { "*": { border: "thick", cardShadow: "hard" } } },
    },
  );
  const tuned = await stylesheet(await serve());
  expect(tuned).toContain(
    "--dms-card-border-width: var(--border-width-thick);",
  );
  expect(tuned).toContain("--dms-card-shadow: var(--dms-shadow-hard);");
  expect(tuned).not.toContain("--dms-card-shadow: var(--dms-shadow-card);");
});

it("draws the card, the sidebar and the ground behind the shell from the surface variables, and blurs the card and the sidebar through the one dms-surface-backdrop utility, which the default leaves at none; a stylesheet that paints the sidebar from its own colour, blurs with a Tailwind step or writes blur(0) fails it", async () => {
  const rule = (css: string, selector: string) =>
    new RegExp(`${selector.replaceAll(".", "\\.")} \\{[^}]*\\}`, "u").exec(
      css,
    )?.[0] ?? "";
  const css = await stylesheet(await serve());
  expect(rule(css, ".dms-sidebar")).toContain(
    "background-color: var(--dms-surface-sidebar);",
  );
  expect(rule(css, ".dms-card")).toContain(
    "background-color: var(--dms-surface-card);",
  );
  for (const selector of [".dms-sidebar", ".dms-card"]) {
    expect(rule(css, selector), selector).toContain(
      "backdrop-filter: var(--dms-surface-backdrop);",
    );
  }
  expect(rule(css, ".dms-ground")).toContain(
    "background-color: var(--dms-surface-ground);",
  );
  expect(rule(css, ".dms-ground")).toContain(
    "background-image: var(--dms-surface-ground-layer);",
  );
  expect(css).toContain("--dms-surface-backdrop: none;");
  expect(css).not.toMatch(/blur\(0/u);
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

it("applies an edited design in place on a page that runs the color-mode plugin and the mockup editor; a module that reads the project's design where nothing above it accepts an update reloads the page, which loses the Studio's undo history, and fails it", async () => {
  design({}, { roles: { primary: "rose" } });
  const server = await serve();
  await loadIntoClientGraph(server, [
    "layers/dms-layout/app/plugins/color-mode.ts",
    "layers/dms-ui/app/build/composables/chart/chartAtom.ts",
    "layers/dms-ui/app/build/utils/designComponents.ts",
    "layers/dms-ui/app/build/utils/designImport.ts",
  ]);
  const sent = await hmrMessages(server);
  await vi.waitFor(
    () => {
      design({}, { roles: { primary: "emerald" } });
      expect(sent.map(({ type }) => type)).toContain("custom");
    },
    { timeout: 10_000, interval: 500 },
  );
  await vi.waitFor(() =>
    expect(
      sent
        .filter(({ type }) => type === "update" || type === "full-reload")
        .flatMap(
          ({ type, updates }) => updates?.map(({ path }) => path) ?? type,
        ),
    ).toEqual([expect.stringMatching(/\/useForcedColorMode\.ts$/u)]),
  );
});
