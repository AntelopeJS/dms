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
const FIRST = 2;
const SECOND = 22;
const THIRD = 5;

/** @param {number} index */
const nameOf = (index) => `${PREFIXES[index % PREFIXES.length]}-e2e-${String(index).padStart(2, "0")}`;

/** @param {number} index */
const definitionOf = (index) => ({
  tree: { component: "DmsCardPanel", props: { padded: true }, children: [{ component: "DmsSectionHeader", props: { title: `Section ${index}`, size: "card" } }] },
});

const DIALOG = "[data-dms-mockup-search-dialog]";

const SPEC = {
  title: "Components search",
  pages: [{ id: "home", title: "Home", tree: USED.map((index) => ({ type: "Composition", options: { uses: nameOf(index) } })) }],
};

/**
 * Whether the card of the composition `name` is selected, drawn inside the canvas and named by the inspector.
 *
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

/**
 * Whether the keyboard is on the Design system canvas, where the arrows walk from the selected card.
 *
 * @param {Page} page
 */
const isOnCanvas = (page) =>
  page
    .waitForFunction(() => document.querySelector("[data-dms-components-viewport]")?.contains(document.activeElement) ?? false, undefined, { timeout: WAIT_MS })
    .then(
      () => true,
      () => false,
    );

/** The mockup search in the Design system tab: Ctrl K opens it alone, finds a composition among 24 by its name and flies the canvas to its card, then hands the keyboard back to the canvas. */
export const journeys = [
  {
    id: "components-search-reaches-a-composition",
    frontend: "dev",
    backend: "dev",
    title: "the mockup search opens alone with Cmd or Ctrl and K in the Design system tab, gives the focus back to the canvas on Escape, finds a composition among 24 by its name, and flies the canvas to its card, selected and named by the inspector, on Enter, on a click and from the top bar's button, with the keyboard back on the canvas each time",
    entryPoint: "/mockup?name=<mockup>&mode=design",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      const mockup = "components-search";
      for (let index = 0; index < COUNT; index += 1) writeDefinition(ctx, nameOf(index), definitionOf(index));
      writeSpec(ctx, mockup, SPEC);
      try {
        await ctx.verify("the mockup compiles", [ctx.equal("pages", await compiledPages(ctx, mockup, 1), 1)], { critical: true });
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        await tab.goto(`/mockup?name=${mockup}&mode=design`);
        const { page } = tab;
        await page.locator("[data-dms-project-grid] [data-dms-component-card]").first().waitFor({ timeout: WAIT_MS });
        await page.waitForTimeout(1500);

        const viewport = page.locator("[data-dms-components-viewport]");
        await viewport.focus({ timeout: WAIT_MS });
        await page.keyboard.press("ControlOrMeta+k");
        await page.locator(DIALOG).waitFor({ timeout: WAIT_MS });
        await page.keyboard.press("Escape");
        await page.locator(DIALOG).waitFor({ state: "detached", timeout: WAIT_MS });
        const isBack = await isOnCanvas(page);
        await ctx.verify("Escape closes the search and gives the focus back to the canvas it was on", [
          ctx.equal("the search closed", await page.locator(DIALOG).count(), 0),
          ctx.holds("the canvas has the focus again", isBack, String(isBack)),
        ]);

        const first = nameOf(FIRST);
        await page.keyboard.press("ControlOrMeta+k");
        const field = page.locator(`${DIALOG} input`);
        await field.waitFor({ timeout: WAIT_MS });
        const isFocused = await field.evaluate((element) => element === document.activeElement);
        const dialogs = await page.locator('[role="dialog"]:visible').count();
        await field.pressSequentially(first, { timeout: WAIT_MS });
        await page.locator(`${DIALOG} [role="option"]`, { hasText: first }).first().waitFor({ timeout: WAIT_MS });
        await field.press("Enter", { timeout: WAIT_MS });
        await page.locator(DIALOG).waitFor({ state: "detached", timeout: WAIT_MS });
        await ctx.verify("Cmd or Ctrl and K opens the search alone, and Enter flies the canvas to the row found, with the keyboard back on the canvas", [
          ctx.holds("the field has the focus", isFocused, String(isFocused)),
          ctx.equal("dialogs open", dialogs, 1),
          ctx.holds("its card is selected, in view and in the inspector", await landsOn(page, first), first),
          ctx.holds("the canvas has the keyboard", await isOnCanvas(page), first),
        ]);

        const second = nameOf(SECOND);
        await page.keyboard.press("ControlOrMeta+k");
        await field.waitFor({ timeout: WAIT_MS });
        await field.pressSequentially(second, { timeout: WAIT_MS });
        const row = page.locator(`${DIALOG} [role="option"]`, { hasText: second }).first();
        await row.waitFor({ timeout: WAIT_MS });
        await row.click({ timeout: WAIT_MS });
        await ctx.verify("a composition is found by its name alone, and a click on its row flies the canvas to it, with the keyboard back on the canvas", [
          ctx.holds("its card is selected, in view and in the inspector", await landsOn(page, second), second),
          ctx.holds("the canvas has the keyboard", await isOnCanvas(page), second),
        ]);

        const third = nameOf(THIRD);
        await page.locator("[data-dms-mockup-search]").first().click({ timeout: WAIT_MS });
        await field.waitFor({ timeout: WAIT_MS });
        await field.pressSequentially(third, { timeout: WAIT_MS });
        await page.locator(`${DIALOG} [role="option"]`, { hasText: third }).first().waitFor({ timeout: WAIT_MS });
        await field.press("Enter", { timeout: WAIT_MS });
        await ctx.verify("a pick in the search the top bar's button opened leaves the keyboard on the canvas, not on the button", [
          ctx.holds("its card is selected, in view and in the inspector", await landsOn(page, third), third),
          ctx.holds("the canvas has the keyboard", await isOnCanvas(page), third),
        ]);
      } finally {
        rmSync(join(root, "mockups", mockup), { recursive: true, force: true });
        for (let index = 0; index < COUNT; index += 1) rmSync(join(root, "design", "components", `${nameOf(index)}.json`), { force: true });
      }
    },
  },
];
