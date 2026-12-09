import { rmSync } from "node:fs";
import { join } from "node:path";
import { writeLightToken } from "./design-system/disk.mjs";
import { MODE_TIMEOUT_MS } from "./design-system/mode.mjs";
import { compiledPages, writeSpec } from "./mockups/spec.mjs";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 */

/**
 * @param {import("@playwright/test").Page} page
 */
const healthRows = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("[data-dms-health-finding]")].map((row) =>
      [row.getAttribute("data-dms-health-finding"), row.getAttribute("data-dms-health-pair"), row.getAttribute("data-dms-health-role")]
        .filter(Boolean)
        .join(":"),
    ),
  );

/**
 * @param {import("@playwright/test").Page} page
 */
async function openHealth(page) {
  await page.locator("[data-dms-mockup-more]").click();
  await page.locator("[data-dms-mockup-health]").click();
  await page.waitForSelector("[data-dms-mockup-health-panel] [data-dms-health-finding]", { timeout: MODE_TIMEOUT_MS });
}

/** The mockup editor's Health panel, opened from the menu of the top bar's `⋯` button: the findings it counts and where its Go to leads. */
export const journeys = [
  {
    id: "health-counts-and-goes-to-a-block-and-a-role",
    frontend: "dev",
    backend: "dev",
    title: "the mockup editor's Health count on the menu button counts the spec's warning and white set on the primary fill, and Go to in the Health panel opens the block on its page and the primary card in its scheme",
    entryPoint: "/mockup?name=<mockup>, Health entry of the top bar's menu",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      const name = "health";
      writeLightToken(root, "#ffffff", "on-primary");
      writeSpec(ctx, name, {
        title: "Health",
        pages: [
          { id: "home", title: "Home", tree: [{ type: "KpiCard", options: { title: "Revenue" } }] },
          { id: "clients", title: "Clients", tree: [{ type: "KpiCard", options: { title: "Clients", to: "/clients" } }] },
        ],
      });
      try {
        await ctx.verify("the mockup compiles", [ctx.equal("pages", await compiledPages(ctx, name, 2), 2)], { critical: true });
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        await tab.goto(`/mockup?name=${name}&page=home`);
        await openHealth(tab.page);
        const rows = await healthRows(tab.page);
        const count = Number(await tab.page.locator("[data-dms-mockup-health-count]").getAttribute("data-dms-mockup-health-count"));
        await ctx.verify(
          "Health lists the own white on the primary fill and the spec's warning, and the count counts each role's check once",
          [
            ctx.holds("an on-fill finding on the primary role", rows.includes("contrast:on-fill:primary"), rows.join()),
            ctx.holds("the spec's warning", rows.includes("spec-warning"), rows.join()),
            ctx.equal("the count on the menu button", count, new Set(rows.map((row, index) => (row.startsWith("contrast:") ? row : index))).size),
          ],
          { critical: true },
        );

        await tab.page.locator('[data-dms-health-finding="spec-warning"]', { hasText: 'key "to"' }).locator("[data-dms-health-go]").click();
        const opened = await tab.page
          .waitForFunction(() => new URL(location.href).searchParams.get("page") === "clients" && !!document.querySelector("[data-dms-mockup-inspector] h2"), undefined, {
            timeout: MODE_TIMEOUT_MS,
          })
          .then(
            () => true,
            () => false,
          );
        const closed = await tab.page
          .waitForSelector("[data-dms-mockup-health-panel]", { state: "detached", timeout: MODE_TIMEOUT_MS })
          .then(
            () => true,
            () => false,
          );
        await ctx.verify("Go to on the warning opens its page with its block selected", [
          ctx.holds("page=clients and the inspector shows the block", opened, tab.page.url()),
          ctx.holds("the panel closed", closed, "health panel"),
        ]);

        await openHealth(tab.page);
        await tab.page.locator('[data-dms-health-finding="contrast"][data-dms-health-role="primary"] [data-dms-health-go]').first().click();
        const focused = await tab.page
          .waitForSelector('[data-dms-design-board="light"] [data-dms-design-role-card="primary"][data-dms-design-focused]', { timeout: MODE_TIMEOUT_MS })
          .then(
            () => true,
            () => false,
          );
        const mark = await tab.page.locator('[data-dms-design-role-card="primary"] [data-dms-design-health-mark]').getAttribute("data-dms-design-health-mark");
        await ctx.verify("Go to on the contrast opens the Design system on the primary card, marked in place", [
          ctx.holds("the light board rings the primary card", focused, "focused"),
          ctx.holds("the card carries the mark with the contrast, below 4.5:1", Number(mark) < 4.5, mark),
        ]);
      } finally {
        rmSync(join(root, "design"), { recursive: true, force: true });
        rmSync(join(root, "mockups", name), { recursive: true, force: true });
      }
    },
  },
];
