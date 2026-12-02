import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 */

const HOME = "/examples/overview";
const BEFORE = "#123456";
const AFTER = "#abcdef";
const REPAINT_TIMEOUT_MS = 10_000;

/** The card surface the page's root element computes, `--ui-bg`. */
function cardSurface() {
  return getComputedStyle(document.documentElement)
    .getPropertyValue("--ui-bg")
    .trim();
}

/**
 * Writes a `design/` into the project whose light context sets the card
 * surface, `ui.bg`, to `hex`.
 *
 * @param {string} root The project
 * @param {string} hex `#rrggbb`
 */
function writeDesign(root, hex) {
  /** @param {string} path @param {unknown} value */
  const write = (path, value) => {
    const file = join(root, "design", path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
  };
  write("theme.json", { resolver: "tokens/design.resolver.json" });
  write("tokens/design.resolver.json", {
    version: "2025.10",
    modifiers: {
      theme: {
        default: "light",
        contexts: { light: [{ $ref: "light.tokens.json" }], dark: [] },
      },
    },
    resolutionOrder: [{ $ref: "#/modifiers/theme" }],
  });
  const components = [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255);
  write("tokens/light.tokens.json", {
    ui: { bg: { $type: "color", $value: { colorSpace: "srgb", components, hex } } },
  });
}

/** The project's design system in `design/`, which the dashboard compiles over the DMS default. */
export const journeys = [
  {
    id: "a-token-edited-in-design-repaints-the-dashboard",
    frontend: "dev",
    title: "a token edited in the project's design/ repaints the open dashboard without a reload, and the server HTML of the next load already carries it",
    entryPoint: "design/tokens/light.tokens.json, edited while ajs dms dev serves the dashboard",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      writeDesign(root, BEFORE);
      try {
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        await tab.goto(HOME);
        await ctx.verify("the dashboard opens with the card surface the project's design/ sets", [ctx.equal("--ui-bg", await tab.page.evaluate(cardSurface), BEFORE)], {
          critical: true,
        });
        await tab.page.evaluate(() => {
          document.documentElement.dataset.designEdit = "open";
        });
        writeDesign(root, AFTER);
        const repainted = await tab.page
          .waitForFunction((hex) => getComputedStyle(document.documentElement).getPropertyValue("--ui-bg").trim() === hex, AFTER, { timeout: REPAINT_TIMEOUT_MS })
          .then(
            () => true,
            () => false,
          );
        await ctx.verify("editing the token repaints the open page, with no reload", [
          ctx.holds("--ui-bg follows the edit", repainted, await tab.page.evaluate(cardSurface)),
          ctx.equal("the page is still the document it opened", await tab.page.evaluate(() => document.documentElement.dataset.designEdit), "open"),
        ]);
        const scriptless = await ctx.browser.newContext({
          javaScriptEnabled: false,
          baseURL: ctx.state.webUrl,
          storageState: await tab.page.context().storageState(),
        });
        try {
          const page = await scriptless.newPage();
          await page.goto(HOME);
          await ctx.verify("the server HTML of the next load carries the edited token before any script runs", [ctx.equal("--ui-bg without JavaScript", await page.evaluate(cardSurface), AFTER)]);
        } finally {
          await scriptless.close();
        }
      } finally {
        rmSync(join(root, "design"), { recursive: true, force: true });
      }
    },
  },
];
