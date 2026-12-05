import { rmSync } from "node:fs";
import { join } from "node:path";
import { compiledPages, writeDefinition, writeSpec } from "./mockups/spec.mjs";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 * @typedef {import("@playwright/test").Page} Page
 */

const WAIT_MS = 30_000;
const NAME = "e2e-tier-banner";
const ENTRY = `[data-dms-project-composition="${NAME}"]`;

const DEFINITION = {
  description: "The loyalty tiers, as a card",
  props: { title: { default: "Loyal customers" } },
  tree: {
    component: "DmsCardPanel",
    props: { padded: true },
    children: [
      { component: "DmsSectionHeader", props: { title: "$props.title" } },
      { component: "DmsStatusPill", props: { label: "Gold", tone: "success" } },
    ],
  },
};

const banner = { type: "Composition", options: { uses: NAME, builtBy: { component: "TierBanner" } } };

const SPEC = {
  title: "Components compositions",
  pages: [
    { id: "customers", title: "Customers", tree: [banner] },
    { id: "orders", title: "Orders", tree: [{ type: "Grid", children: [banner] }] },
  ],
};

/**
 * @param {Page} page
 * @param {string} selector
 */
const shows = (page, selector) =>
  page.waitForSelector(selector, { state: "visible", timeout: WAIT_MS }).then(
    () => true,
    () => false,
  );

/** The project's named compositions in Components mode, their uses in the mockup, and the inspector of one. */
export const journeys = [
  {
    id: "components-mode-lists-the-project-compositions",
    frontend: "dev",
    backend: "dev",
    title: "Components mode lists a named composition of design/components with its props, a live preview and the two Compositions of the mockup that use it; selecting it opens its inspector, a change to the badges it draws tints it whole, and Go to selects its use on Orders",
    entryPoint: "/mockup?name=<mockup>, Components mode",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      const mockup = "components-compositions";
      writeDefinition(ctx, NAME, DEFINITION);
      writeSpec(ctx, mockup, SPEC);
      try {
        await ctx.verify("the mockup compiles", [ctx.equal("pages", await compiledPages(ctx, mockup, 2), 2)], { critical: true });
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        await tab.goto(`/mockup?name=${mockup}&mode=components`);
        const listed = await shows(tab.page, `${ENTRY} [data-dms-project-composition-sample] [data-dms-atom]`);
        const text = listed ? ((await tab.page.locator(ENTRY).textContent()) ?? "") : "";
        await ctx.verify(
          "the compositions card lists it with its props, a live preview and its two uses",
          [
            ctx.holds("listed with a drawn preview", listed, "entry"),
            ctx.holds("its prop", text.includes("title"), text.slice(0, 120)),
            ctx.holds("used in 2 places", text.includes("Used in 2 places"), text.slice(0, 120)),
            ctx.equal("a Go to per use", await tab.page.locator(`${ENTRY} [data-dms-project-composition-go-to]`).count(), 2),
          ],
          { critical: true },
        );

        await tab.page.locator(ENTRY).dispatchEvent("click");
        const inspected = await shows(tab.page, "[data-dms-composition-inspector]");
        const link = inspected ? ((await tab.page.locator("[data-dms-composition-inspector-link]").textContent()) ?? "") : "";
        await ctx.verify("selecting it opens its inspector, kept in the URL", [
          ctx.holds("the inspector names it", (await tab.page.locator("[data-dms-components-inspector-title]").textContent())?.trim() === NAME, "title"),
          ctx.holds("it says what builds it", link.includes("TierBanner"), link.slice(0, 160)),
          ctx.holds("the URL names it", new URL(tab.page.url()).searchParams.get("component") === `compositions/${NAME}`, tab.page.url()),
        ]);

        await tab.page.locator('[data-dms-component-card="badges"]').dispatchEvent("click");
        await tab.page.locator("[data-dms-tuner-rung=atom]").hover({ timeout: WAIT_MS });
        const tint = await tab.page
          .waitForFunction((entry) => document.querySelectorAll('[data-dms-component-card="compositions"] [data-dms-canvas-mark=reach]').length === 1 && document.querySelectorAll(`${entry} [data-dms-canvas-mark=reach]`).length === 0, ENTRY, { timeout: WAIT_MS })
          .then(
            () => true,
            () => false,
          );
        await ctx.verify("All badges tints the composition whole, never a pad around its pill", [ctx.holds("one tint on the card, none inside the entry", tint, "reach marks")]);
        await tab.page.mouse.move(1, 1);

        await tab.page.locator(`${ENTRY} [data-dms-project-composition-go-to]`).nth(1).dispatchEvent("click");
        const selected = await shows(tab.page, "[data-dms-mockup-selection]");
        await ctx.verify("its Go to selects the use on Orders", [ctx.holds("Orders, its Composition selected", selected && new URL(tab.page.url()).searchParams.get("page") === "orders", tab.page.url())]);
      } finally {
        rmSync(join(root, "mockups", mockup), { recursive: true, force: true });
        rmSync(join(root, "design", "components", `${NAME}.json`), { force: true });
      }
    },
  },
];
