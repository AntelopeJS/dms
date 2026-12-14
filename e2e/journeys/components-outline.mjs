import { rmSync } from "node:fs";
import { join } from "node:path";
import { compiledPages, writeDefinition, writeSpec } from "./mockups/spec.mjs";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 * @typedef {import("@playwright/test").Page} Page
 */

const WAIT_MS = 30_000;
const COUNT = 24;
const USED = [0, 7, 13];
const PREFIXES = ["kpi", "order", "customer", "loyalty", "stock", "support"];
const SEARCHED = 22;
const OPENING_ZOOM = 0.5;
/** A laptop window: with the outline open, the opening shows the project lane alone. */
const LAPTOP = { width: 1440, height: 900 };
const JUMPED = 2;

/** @param {number} index */
const nameOf = (index) => `${PREFIXES[index % PREFIXES.length]}-e2e-${String(index).padStart(2, "0")}`;

/** @param {number} index */
const definitionOf = (index) => ({
  tree: { component: "DmsCardPanel", props: { padded: true }, children: [{ component: "DmsSectionHeader", props: { title: `Section ${index}`, size: "card" } }] },
});

const SPEC = {
  title: "Components outline",
  pages: [{ id: "home", title: "Home", tree: USED.map((index) => ({ type: "Composition", options: { uses: nameOf(index) } })) }],
};

/**
 * @param {Page} page
 * @param {string} name
 */
const landsOn = (page, name) =>
  page
    .waitForFunction(
      (wanted) => {
        const card = document.querySelector(`[data-dms-component-card="composition:${wanted}"]`);
        const view = document.querySelector("[data-dms-components-viewport]")?.getBoundingClientRect();
        const box = card?.getBoundingClientRect();
        const title = document.querySelector("[data-dms-components-inspector-title]")?.textContent ?? "";
        return (
          !!card?.hasAttribute("data-selected") &&
          !!box &&
          !!view &&
          box.left >= view.left &&
          box.right <= view.right &&
          box.top >= view.top &&
          box.top < view.bottom &&
          title.includes(wanted)
        );
      },
      name,
      { timeout: WAIT_MS },
    )
    .then(
      () => true,
      () => false,
    );

/** @param {Page} page */
const rows = (page) => page.locator("[data-dms-outline-item]").evaluateAll((items) => items.map((item) => item.getAttribute("data-dms-outline-item")));

/**
 * Tabs into the outline's tree, which holds one tab stop, then Shift+Tab leaves it for the button before it.
 *
 * @param {Ctx} ctx
 * @param {Page} page
 */
async function leavesTheTree(ctx, page) {
  await page.locator('[data-dms-components-outline] [role="tree"] [tabindex="0"]').first().focus({ timeout: WAIT_MS });
  const stops = await page.locator('[data-dms-components-outline] [role="tree"] [tabindex="0"]').count();
  await page.keyboard.press("Shift+Tab");
  const isOut = await page
    .locator('[data-dms-components-outline] [role="tree"]')
    .evaluate((tree) => !tree.contains(document.activeElement));
  await ctx.verify("the tree holds one tab stop and Shift+Tab leaves it", [ctx.equal("tab stops in the tree", stops, 1), ctx.holds("Shift+Tab leaves the tree", isOut, String(isOut))]);
}

/**
 * Opens the filter menu beside the search, reads each filter's count, chooses Used and removes it from its chip.
 *
 * @param {Ctx} ctx
 * @param {Page} page
 */
async function checksTheFilter(ctx, page) {
  await page.locator("[data-dms-outline-filter]").click({ timeout: WAIT_MS });
  await page.locator("[data-dms-outline-filter-item]").first().waitFor({ timeout: WAIT_MS });
  const chips = await page
    .locator("[data-dms-outline-filter-item]")
    .evaluateAll((elements) => elements.map((item) => ({ chip: item.getAttribute("data-dms-outline-filter-item"), count: Number.parseInt((item.textContent ?? "").replace(/\D+/g, ""), 10) })));
  /** @param {string} chip */
  const countOf = (chip) => chips.find((entry) => entry.chip === chip)?.count;
  await page.locator('[data-dms-outline-filter-item="used"]').click({ timeout: WAIT_MS });
  const active = ((await page.locator("[data-dms-outline-active-filter]").textContent({ timeout: WAIT_MS })) ?? "").trim();
  const usedRows = (await rows(page)).filter((id) => id?.startsWith("composition:")).length;
  await page.locator("[data-dms-outline-active-filter]").click({ timeout: WAIT_MS });
  const isCleared = (await page.locator("[data-dms-outline-active-filter]").count()) === 0;
  const oneRow = await page.evaluate(() => {
    const search = document.querySelector("input[data-dms-outline-search]")?.getBoundingClientRect();
    const filter = document.querySelector("[data-dms-outline-filter]")?.getBoundingClientRect();
    return !!search && !!filter && Math.abs(search.top + search.height / 2 - (filter.top + filter.height / 2)) < 2;
  });
  await ctx.verify(
    "the filter menu beside the search counts the compositions from their uses, and a filter chosen shows as a chip that removes it",
    [
      ctx.equal("all", countOf("all"), COUNT),
      ctx.equal("used", countOf("used"), USED.length),
      ctx.equal("unused", countOf("unused"), COUNT - USED.length),
      ctx.equal("invalid", countOf("invalid"), 0),
      ctx.holds("the search and the filter share one row", oneRow, String(oneRow)),
      ctx.holds("the chip names the filter and its count", active.includes(String(USED.length)), active),
      ctx.equal("rows under Used", usedRows, USED.length),
      ctx.holds("the chip removes the filter", isCleared, String(isCleared)),
    ],
    { critical: true },
  );
}

/** The Components mode's outline and its quick jump. */
export const journeys = [
  {
    id: "components-mode-outline-and-quick-jump-reach-a-composition",
    frontend: "dev",
    backend: "dev",
    title: "Components mode's outline counts the compositions per chip, finds one by search and flies the canvas to it on a click, Cmd or Ctrl and K finds another and flies to it on Enter, a group folds, and the outline folds to a rail and opens again",
    entryPoint: "/mockup?name=<mockup>&mode=components",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      const mockup = "components-outline";
      for (let index = 0; index < COUNT; index += 1) writeDefinition(ctx, nameOf(index), definitionOf(index));
      writeSpec(ctx, mockup, SPEC);
      try {
        await ctx.verify("the mockup compiles", [ctx.equal("pages", await compiledPages(ctx, mockup, 1), 1)], { critical: true });
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        await tab.page.setViewportSize(LAPTOP);
        await tab.goto(`/mockup?name=${mockup}&mode=components`);
        const outline = tab.page.locator("[data-dms-components-outline]");
        await outline.waitFor({ timeout: WAIT_MS });
        await tab.page.locator("[data-dms-project-grid] [data-dms-component-card]").first().waitFor({ timeout: WAIT_MS });
        await tab.page.waitForTimeout(1500);

        const opening = await tab.page.evaluate(() => {
          const view = document.querySelector("[data-dms-components-viewport]")?.getBoundingClientRect();
          const inView = [...document.querySelectorAll("[data-dms-project-composition-sample]")].filter((sample) => {
            const box = sample.getBoundingClientRect();
            return !!view && box.right > view.left && box.left < view.right && box.bottom > view.top && box.top < view.bottom && sample.querySelector("[data-dms-atom]") !== null;
          }).length;
          const zoom = parseFloat(getComputedStyle(document.querySelector("[data-dms-components-world]") ?? document.body).getPropertyValue("--dms-zoom")) || 1;
          return { zoom, inView, isTile: document.querySelector("[data-dms-components-world]")?.hasAttribute("data-tile") ?? true };
        });
        await ctx.verify(
          "at a laptop window with the outline open, the canvas opens on live renders of the project lane at half size or closer",
          [
            ctx.holds("at half size or closer", opening.zoom >= OPENING_ZOOM, JSON.stringify(opening)),
            ctx.holds("no name tile", !opening.isTile, JSON.stringify(opening)),
            ctx.holds("compositions drawn in view", opening.inView > 0, JSON.stringify(opening)),
          ],
          { critical: true },
        );

        await checksTheFilter(ctx, tab.page);
        await leavesTheTree(ctx, tab.page);

        const searched = nameOf(SEARCHED);
        await tab.page.locator("input[data-dms-outline-search]").fill(searched, { timeout: WAIT_MS });
        const found = (await rows(tab.page)).filter((id) => id?.startsWith("composition:"));
        await tab.page.locator(`[data-dms-outline-item="composition:${searched}"]`).click({ timeout: WAIT_MS });
        await ctx.verify("the search finds the composition and a click flies the canvas to it", [
          ctx.equal("compositions listed", JSON.stringify(found), JSON.stringify([`composition:${searched}`])),
          ctx.holds("its card is selected, in view and in the inspector", await landsOn(tab.page, searched), searched),
        ]);
        await tab.page.locator("input[data-dms-outline-search]").fill("", { timeout: WAIT_MS });

        const jumped = nameOf(JUMPED);
        const search = tab.page.locator("input[data-dms-outline-search]");
        await search.focus({ timeout: WAIT_MS });
        await tab.page.keyboard.press("ControlOrMeta+k");
        await tab.page.locator("[data-dms-quick-jump-input]").waitFor({ timeout: WAIT_MS });
        await tab.page.keyboard.press("Escape");
        const isBack = await search.evaluate((element) => element === document.activeElement);
        await ctx.verify("Escape closes the quick jump and gives the focus back to where it was", [ctx.holds("the search has the focus again", isBack, String(isBack))]);

        await tab.page.keyboard.press("ControlOrMeta+k");
        const field = tab.page.locator("[data-dms-quick-jump-input]");
        await field.waitFor({ timeout: WAIT_MS });
        const isFocused = await field.evaluate((element) => element === document.activeElement);
        const dialogs = await tab.page.locator('[role="dialog"]:visible').count();
        await field.pressSequentially(jumped, { timeout: WAIT_MS });
        await field.press("Enter", { timeout: WAIT_MS });
        await ctx.verify("Cmd or Ctrl and K opens the quick jump alone, and Enter flies to the row found", [
          ctx.holds("the field has the focus", isFocused, String(isFocused)),
          ctx.equal("dialogs open", dialogs, 1),
          ctx.holds("its card is selected, in view and in the inspector", await landsOn(tab.page, jumped), jumped),
          ctx.equal("the quick jump closed", await tab.page.locator("[data-dms-quick-jump]").count(), 0),
        ]);

        const isCanvas = await tab.page.locator("[data-dms-components-viewport]").evaluate((element) => element === document.activeElement);
        await tab.page.keyboard.press("ArrowRight");
        const moved = await tab.page
          .waitForFunction(
            (from) => {
              const selected = document.querySelector('[data-dms-component-card][data-selected]')?.getAttribute("data-dms-component-card");
              return !!selected && selected !== `composition:${from}`;
            },
            jumped,
            { timeout: WAIT_MS },
          )
          .then(
            () => true,
            () => false,
          );
        await ctx.verify("after Enter the canvas has the keyboard, so ArrowRight walks on from the card", [
          ctx.holds("the canvas has the focus", isCanvas, String(isCanvas)),
          ctx.holds("ArrowRight selects the next card", moved, String(moved)),
        ]);

        const before = (await rows(tab.page)).filter((id) => id?.startsWith("composition:kpi-")).length;
        await tab.page.locator('[data-dms-outline-group="kpi"]').click({ timeout: WAIT_MS });
        const after = (await rows(tab.page)).filter((id) => id?.startsWith("composition:kpi-")).length;
        await tab.page.locator('[data-dms-mockup-panel-close="left"]').click({ timeout: WAIT_MS });
        const isRail = await tab.page.locator('[data-dms-drawer-rail="left"]').isVisible();
        const isGone = (await outline.count()) === 0;
        await tab.page.locator('[data-dms-mockup-panel-open="left"]').click({ timeout: WAIT_MS });
        await outline.waitFor({ timeout: WAIT_MS });
        await ctx.verify("a group folds, and the outline folds to a rail and opens again", [
          ctx.equal("kpi rows before the fold", before, COUNT / PREFIXES.length),
          ctx.equal("kpi rows after it", after, 0),
          ctx.holds("the rail shows and the panel is gone", isRail && isGone, JSON.stringify({ isRail, isGone })),
          ctx.holds("the panel is back", await outline.isVisible(), "outline"),
        ]);
      } finally {
        rmSync(join(root, "mockups", mockup), { recursive: true, force: true });
        for (let index = 0; index < COUNT; index += 1) rmSync(join(root, "design", "components", `${nameOf(index)}.json`), { force: true });
      }
    },
  },
];
