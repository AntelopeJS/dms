import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fieldOf } from "../mcp-bridge.mjs";
import { MODE_TIMEOUT_MS, openDesignMode } from "./design-system/mode.mjs";
import { compiledPages, writeSpec } from "./mockups/spec.mjs";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 * @typedef {import("@antelopejs/dms/e2e").Tab} Tab
 */

const NAME = "named-design";
const DASHBOARD_PAGE = "/foundations/foundations-feedback";
const POLL_MS = 250;

/**
 * The JSON a file holds, or null when there is no such file.
 *
 * @param {string} file
 */
function jsonIn(file) {
  if (!existsSync(file)) return null;
  /** @type {unknown} */
  const parsed = JSON.parse(readFileSync(file, "utf8"));
  return parsed;
}

/**
 * The palette a `theme.json` under `folder` points the secondary role at, or null when there is no file.
 *
 * @param {string} folder
 */
function secondaryIn(folder) {
  const theme = jsonIn(join(folder, "theme.json"));
  return theme === null ? null : (fieldOf(fieldOf(theme, "roles"), "secondary") ?? null);
}

/**
 * Waits until `read` answers `want`, or the mode timeout passes; what it last answered.
 *
 * @param {() => unknown} read
 * @param {unknown} want
 */
async function settles(read, want) {
  const deadline = Date.now() + MODE_TIMEOUT_MS;
  let seen = read();
  while (seen !== want && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    seen = read();
  }
  return seen;
}

/**
 * The text of the chip's name, once it reads `name`, or what it read at the deadline.
 *
 * @param {import("@playwright/test").Page} page
 * @param {string} name
 */
async function chipReads(page, name) {
  const reads = await page
    .waitForFunction((want) => document.querySelector("[data-dms-design-chip-name]")?.textContent?.trim() === want, name, { timeout: MODE_TIMEOUT_MS })
    .then(
      () => true,
      () => false,
    );
  return reads ? name : ((await page.locator("[data-dms-design-chip-name]").textContent())?.trim() ?? "");
}

/**
 * Has the chip's panel, which lists the project's systems, open: picking a row leaves it open.
 *
 * @param {import("@playwright/test").Page} page
 */
async function openChip(page) {
  const panel = page.locator("[data-dms-design-chip-panel]");
  if (!(await panel.isVisible())) await page.locator("[data-dms-design-chip]").click({ timeout: MODE_TIMEOUT_MS });
  await panel.waitFor({ timeout: MODE_TIMEOUT_MS });
}

/**
 * The dashboard page's secondary colour at shade 500 and the colour of the `rose` palette's, as the browser resolves them.
 *
 * @param {Tab} tab
 */
function dashboardSecondary(tab) {
  return tab.page.evaluate(() => {
    const probe = document.createElement("span");
    document.body.append(probe);
    const resolve = (/** @type {string} */ value) => {
      probe.style.color = value;
      return getComputedStyle(probe).color;
    };
    const paint = { secondary: resolve("var(--ui-color-secondary-500)"), rose: resolve("var(--color-rose-500)") };
    probe.remove();
    return paint;
  });
}

/**
 * Waits until the dashboard's secondary shade 500 is the `rose` one, or the mode timeout passes; what it last read.
 *
 * @param {Tab} tab
 */
async function dashboardTurnsRose(tab) {
  const deadline = Date.now() + MODE_TIMEOUT_MS;
  let paint = await dashboardSecondary(tab);
  while (paint.secondary !== paint.rose && Date.now() < deadline) {
    await tab.page.waitForTimeout(POLL_MS);
    paint = await dashboardSecondary(tab);
  }
  return paint;
}

/** A mockup's named design systems: the chip's picker, the system an edit lands in, and the ★ platform the dashboard is built from. */
export const journeys = [
  {
    id: "a-mockup-picks-a-named-design-system-and-the-platform-flag-moves-the-dashboard",
    frontend: "dev",
    backend: "dev",
    title: "a mockup makes a blank design system from the Aa chip, its edits land in that system with design/ and no draft untouched, the picker switches back with no confirmation, and Set as platform moves the dashboard only once confirmed",
    entryPoint: "/mockup?name=<mockup>, the Aa chip, Design system mode, a dashboard page in a second tab",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      const system = join(root, "design-systems", NAME);
      const platformFile = join(root, "design-systems", "platform.json");
      const spec = join(root, "mockups", NAME, "spec.json");
      const draft = join(root, "mockups", NAME, "design-draft");
      const usedBySpec = () => fieldOf(jsonIn(spec), "design") ?? null;
      writeSpec(ctx, NAME, { title: "Named design", pages: [{ id: "home", title: "Home", tree: [{ type: "KpiCard", options: { title: "Revenue" } }] }] });
      try {
        await ctx.verify("the mockup compiles", [ctx.equal("pages", await compiledPages(ctx, NAME, 1), 1)], { critical: true });
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        const dashboard = await ctx.tab("admin");
        await dashboard.goto(DASHBOARD_PAGE);
        await dashboard.page.getByRole("button", { name: "Try it" }).first().waitFor();
        const before = await dashboardSecondary(dashboard);
        await ctx.verify("the dashboard starts with a secondary colour that is not the rose palette's", [ctx.holds("secondary differs from rose", before.secondary !== before.rose, JSON.stringify(before))], { critical: true });

        await tab.goto(`/mockup?name=${NAME}&page=home`);
        await tab.page.locator("[data-dms-design-chip]").waitFor({ timeout: MODE_TIMEOUT_MS });
        await openChip(tab.page);
        await tab.page.locator('[data-dms-design-system-row="default"] [data-dms-design-system-check]').waitFor({ timeout: MODE_TIMEOUT_MS });
        await tab.page.locator("[data-dms-design-system-new]").click();
        await tab.page.locator("[data-dms-design-system-new-blank]").click();
        const named = await chipReads(tab.page, NAME);
        await ctx.verify(
          "a blank system made from the chip is named after the mockup, the mockup's spec names it and the chip shows it",
          [
            ctx.equal("the chip's name", named, NAME),
            ctx.equal("the spec's design", await settles(usedBySpec, NAME), NAME),
            ctx.holds("design-systems/<name>/ holds its theme file", existsSync(join(system, "theme.json")), system),
            ctx.equal("no mockup draft", existsSync(draft), false),
          ],
          { critical: true },
        );

        await openDesignMode(tab.page);
        await ctx.verify("the Design system tab names the system, as no platform", [
          ctx.equal("the header's name", (await tab.page.locator("[data-dms-design-system-name]").textContent())?.trim(), NAME),
          ctx.holds("the header shows a version", (await tab.page.locator("[data-dms-design-system-version]").textContent())?.trim().startsWith("v") === true, "version"),
          ctx.equal("the ★ badge", await tab.page.locator("[data-dms-design-system-platform]").count(), 0),
          ctx.equal("the live box", await tab.page.locator("[data-dms-design-live]").count(), 0),
        ]);

        await tab.page.locator('[data-dms-design-role-row="secondary"] button[aria-controls="dms-design-role-secondary"]').click();
        await tab.page.locator('[data-dms-design-role-row="secondary"] [data-dms-design-palette="rose"]').click();
        await ctx.verify(
          "picking a palette is written to the system's theme.json at once, with design/ and the mockup untouched and no draft started",
          [
            ctx.equal("roles.secondary in design-systems/<name>/", await settles(() => secondaryIn(system), "rose"), "rose"),
            ctx.equal("roles.secondary in design/", secondaryIn(join(root, "design")), null),
            ctx.equal("no mockup draft", existsSync(draft), false),
            ctx.equal("no draft chip", await tab.page.locator("[data-dms-design-draft-chip]").count(), 0),
            ctx.equal("the platform file", existsSync(platformFile), false),
          ],
          { critical: true },
        );

        await tab.page.locator('[data-dms-mockup-mode-switch] [role="radio"]', { hasText: "Diagram" }).click();
        await openChip(tab.page);
        await tab.page.locator('[data-dms-design-system-row="default"]').click();
        const switchedBack = await chipReads(tab.page, "default");
        await ctx.verify("choosing default in the picker switches the mockup back with no confirmation, and leaves both systems as they were", [
          ctx.equal("the chip's name", switchedBack, "default"),
          ctx.equal("no confirmation", await tab.page.locator("[data-dms-design-platform-confirm]").count(), 0),
          ctx.equal("the spec's design", await settles(usedBySpec, "default"), "default"),
          ctx.equal("roles.secondary in design-systems/<name>/", secondaryIn(system), "rose"),
          ctx.equal("roles.secondary in design/", secondaryIn(join(root, "design")), null),
        ]);

        await openChip(tab.page);
        await tab.page.locator(`[data-dms-design-system-row="${NAME}"]`).click();
        await chipReads(tab.page, NAME);
        await openChip(tab.page);
        await tab.page.locator("[data-dms-design-open]").click({ timeout: MODE_TIMEOUT_MS });
        await tab.page.waitForSelector("[data-dms-design-board]", { timeout: MODE_TIMEOUT_MS });
        await tab.page.locator("[data-dms-design-set-platform]").click();
        await tab.page.locator("[data-dms-design-platform-confirm]").waitFor({ timeout: MODE_TIMEOUT_MS });
        await ctx.verify("asking for the platform changes nothing before the confirmation", [
          ctx.equal("the platform file", existsSync(platformFile), false),
          ctx.equal("the ★ badge", await tab.page.locator("[data-dms-design-system-platform]").count(), 0),
          ctx.holds("the dashboard's secondary colour is unchanged", (await dashboardSecondary(dashboard)).secondary === before.secondary, JSON.stringify(before)),
        ]);

        await tab.page.locator("[data-dms-design-platform-set]").click();
        const moved = await settles(() => fieldOf(jsonIn(platformFile), "platform") ?? null, NAME);
        const after = await dashboardTurnsRose(dashboard);
        await tab.page.locator("[data-dms-design-live]").waitFor({ timeout: MODE_TIMEOUT_MS });
        await ctx.verify("the confirmation makes the system the platform, and the open dashboard takes its palette", [
          ctx.equal("platform.json's platform", moved, NAME),
          ctx.equal("the ★ badge", await tab.page.locator("[data-dms-design-system-platform]").count(), 1),
          ctx.equal("the live box", await tab.page.locator("[data-dms-design-live]").count(), 1),
          ctx.holds("the dashboard's secondary is the rose palette's", after.secondary === after.rose && after.secondary !== before.secondary, JSON.stringify({ before, after })),
          ctx.equal("design/ untouched", secondaryIn(join(root, "design")), null),
        ]);
      } finally {
        rmSync(join(root, "design-systems"), { recursive: true, force: true });
        rmSync(join(root, "mockups", NAME), { recursive: true, force: true });
        rmSync(join(root, ".antelope", "design-history"), { recursive: true, force: true });
      }
    },
  },
];
