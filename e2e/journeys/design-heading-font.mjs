import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 * @typedef {import("@antelopejs/dms/e2e").Tab} Tab
 * @typedef {{ heading: string, body: string, headingFont: string }} Fonts
 */

const PAGE = "/foundations/foundations-feedback";
const HEADING_FONT = "Geist Mono";
const REPAINT_TIMEOUT_MS = 15_000;
const REPAINT_POLL_MS = 250;

/**
 * @param {Tab} tab
 * @returns {Promise<Fonts>}
 */
async function fontsOf(tab) {
  const title = tab.page.locator("h1").first();
  await title.waitFor();
  return {
    heading: await title.evaluate((node) => getComputedStyle(node).fontFamily),
    body: await tab.page.evaluate(() => getComputedStyle(document.body).fontFamily),
    headingFont: await tab.page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--font-heading").trim(),
    ),
  };
}

/**
 * @param {Tab} tab
 * @returns {Promise<Fonts | undefined>}
 */
async function repainted(tab) {
  const deadline = Date.now() + REPAINT_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const fonts = await fontsOf(tab);
    if (fonts.heading.startsWith(`"${HEADING_FONT}"`)) return fonts;
    await tab.page.waitForTimeout(REPAINT_POLL_MS);
  }
  return undefined;
}

/** @param {string} root */
function writeHeadingFont(root) {
  /** @param {string} path @param {unknown} value */
  const write = (path, value) => writeFileSync(join(root, path), `${JSON.stringify(value, null, 2)}\n`);
  mkdirSync(join(root, "tokens"), { recursive: true });
  write("theme.json", { resolver: "tokens/design.resolver.json" });
  write("tokens/design.resolver.json", {
    version: "2025.10",
    sets: { base: { sources: [{ $ref: "base.tokens.json" }] } },
    resolutionOrder: [{ $ref: "#/sets/base" }],
  });
  write("tokens/base.tokens.json", {
    font: { heading: { $type: "fontFamily", $value: [HEADING_FONT, "monospace"] } },
  });
}

export const journeys = [
  {
    id: "a-heading-font-set-in-design-reaches-page-titles",
    frontend: "dev",
    title: "page titles follow the body font until design/ sets font.heading, then take it while the body keeps its font",
    entryPoint: "design/tokens/base.tokens.json font.heading, written while ajs dms dev serves the dashboard",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      const design = join(root, "design");
      rmSync(design, { recursive: true, force: true });
      try {
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        await tab.goto(PAGE);
        const before = await fontsOf(tab);
        await ctx.verify(
          "without design/, the page title reads the body font",
          [{ name: "title font is the body font", pass: before.heading === before.body, detail: JSON.stringify(before) }],
          { critical: true },
        );

        writeHeadingFont(design);
        const after = await repainted(tab);
        await ctx.verify("the open dashboard draws the page title in the heading font design/ sets", [
          { name: `title font is ${HEADING_FONT}`, pass: after !== undefined, detail: JSON.stringify(after ?? (await fontsOf(tab))) },
          { name: "the body keeps its font", pass: after?.body === before.body, detail: JSON.stringify({ before, after }) },
        ]);
      } finally {
        rmSync(design, { recursive: true, force: true });
      }
    },
  },
];
