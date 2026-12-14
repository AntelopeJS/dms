import { rmSync } from "node:fs";
import { join } from "node:path";
import { selectOnCanvas } from "./design-system/canvas.mjs";
import { compiledPages, writeDefinition, writeSpec } from "./mockups/spec.mjs";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 * @typedef {import("@playwright/test").Page} Page
 */

const WAIT_MS = 30_000;
const NAME = "e2e-tier-banner";
const CARD = `[data-dms-component-card="composition:${NAME}"]`;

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

/** The project's named compositions on the Design system canvas, their uses in the mockup, and the inspector of one. */
export const journeys = [
  {
    id: "components-mode-lists-the-project-compositions",
    frontend: "dev",
    backend: "dev",
    title: "the Design system tab draws a named composition of design/components as a card of the project grid with a live preview and its two uses; selecting it opens its inspector with its props, its uses and what builds it, a change to the badges it draws tints its card whole, and the inspector's Go to selects its use on Orders",
    entryPoint: "/mockup?name=<mockup>, Design system tab",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      const mockup = "components-compositions";
      writeDefinition(ctx, NAME, DEFINITION);
      writeSpec(ctx, mockup, SPEC);
      try {
        await ctx.verify("the mockup compiles", [ctx.equal("pages", await compiledPages(ctx, mockup, 2), 2)], { critical: true });
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        await tab.goto(`/mockup?name=${mockup}&mode=design`);
        await selectOnCanvas(tab.page, CARD);
        const drawn = await shows(tab.page, `${CARD} [data-dms-project-composition-sample] [data-dms-atom]`);
        const label = drawn ? ((await tab.page.locator(`${CARD} [data-dms-canvas-label]`).first().textContent()) ?? "") : "";
        await ctx.verify(
          "the project grid draws it as a card of its own, named, with a live preview",
          [ctx.holds("drawn with a preview", drawn, "card"), ctx.holds("named on its label", label.includes(NAME), label.slice(0, 120))],
          { critical: true },
        );

        await tab.page.locator(CARD).dispatchEvent("click");
        const inspected = await shows(tab.page, "[data-dms-composition-inspector]");
        const outline = await tab.page.locator(`${CARD} [data-dms-component-card-frame]`).evaluate((frame) => {
          const style = getComputedStyle(frame);
          return { style: style.outlineStyle, width: Number.parseFloat(style.outlineWidth), offset: Number.parseFloat(style.outlineOffset) };
        });
        await ctx.verify("the selected composition card is outlined on its surface, as the registry cards are, so the outline follows the surface's corner", [
          ctx.equal("outline style", outline.style, "solid"),
          ctx.holds("an outline drawn at a distance", outline.width > 0 && outline.offset > 0, JSON.stringify(outline)),
        ]);
        const inspector = inspected ? ((await tab.page.locator("[data-dms-composition-inspector]").textContent()) ?? "") : "";
        const link = inspected ? ((await tab.page.locator("[data-dms-composition-inspector-link]").textContent()) ?? "") : "";
        await ctx.verify(
          "selecting it opens its inspector, kept in the URL, with its props, its two uses and what builds it",
          [
            ctx.holds("the inspector names it", (await tab.page.locator("[data-dms-components-inspector-title]").textContent())?.trim() === NAME, "title"),
            ctx.holds("its prop", ((await tab.page.locator("[data-dms-composition-inspector-prop]").first().textContent()) ?? "").includes("title"), "prop"),
            ctx.holds("used in 2 places", inspector.includes("Used in 2 places"), inspector.slice(0, 200)),
            ctx.equal("a Go to per use", await tab.page.locator("[data-dms-composition-inspector-go-to]").count(), 2),
            ctx.holds("it says what builds it", link.includes("TierBanner"), link.slice(0, 160)),
            ctx.holds("the URL names it", new URL(tab.page.url()).searchParams.get("component") === `compositions/${NAME}`, tab.page.url()),
          ],
          { critical: true },
        );

        await tab.page.locator('[data-dms-component-card="badges"]').dispatchEvent("click");
        await tab.page.locator("[data-dms-tuner-rung=atom]").hover({ timeout: WAIT_MS });
        const tint = await tab.page
          .waitForFunction((card) => document.querySelector(card)?.hasAttribute("data-reached") === true && document.querySelectorAll(`${card} [data-dms-canvas-mark=reach][data-dms-canvas-mark-for=pad]`).length === 0, CARD, { timeout: WAIT_MS })
          .then(
            () => true,
            () => false,
          );
        await ctx.verify("All badges tints the composition's card whole, never a pad around its pill", [ctx.holds("the card reached, no pad inside it", tint, "reach")]);
        await tab.page.mouse.move(1, 1);

        await tab.page.locator(CARD).dispatchEvent("click");
        await tab.page.locator("[data-dms-composition-inspector-go-to]").nth(1).dispatchEvent("click");
        const selected = await shows(tab.page, "[data-dms-mockup-selection]");
        await ctx.verify("the inspector's Go to selects the use on Orders", [ctx.holds("Orders, its Composition selected", selected && new URL(tab.page.url()).searchParams.get("page") === "orders", tab.page.url())]);
      } finally {
        rmSync(join(root, "mockups", mockup), { recursive: true, force: true });
        rmSync(join(root, "design", "components", `${NAME}.json`), { force: true });
      }
    },
  },
];
