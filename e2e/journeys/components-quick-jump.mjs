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
const JUMPED = 2;
const SEARCHED = 22;

/** @param {number} index */
const nameOf = (index) => `${PREFIXES[index % PREFIXES.length]}-e2e-${String(index).padStart(2, "0")}`;

/** @param {number} index */
const definitionOf = (index) => ({
  tree: { component: "DmsCardPanel", props: { padded: true }, children: [{ component: "DmsSectionHeader", props: { title: `Section ${index}`, size: "card" } }] },
});

const SPEC = {
  title: "Components quick jump",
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

/** The quick jump of the Design system canvas: opened with Cmd or Ctrl and K, it finds a composition by its name and flies the canvas to it. */
export const journeys = [
  {
    id: "components-quick-jump-reaches-a-composition",
    frontend: "dev",
    backend: "dev",
    title: "the Design system tab's quick jump opens alone with Cmd or Ctrl and K, gives the focus back to the canvas on Escape, finds a composition among 24 by its name, and flies the canvas to its card, selected and named by the inspector, on Enter and on a click",
    entryPoint: "/mockup?name=<mockup>&mode=design",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      const mockup = "components-quick-jump";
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
        await page.locator("[data-dms-quick-jump-input]").waitFor({ timeout: WAIT_MS });
        await page.keyboard.press("Escape");
        const isBack = await viewport.evaluate((element) => element === document.activeElement);
        await ctx.verify("Escape closes the quick jump and gives the focus back to the canvas it was on", [
          ctx.equal("the quick jump closed", await page.locator("[data-dms-quick-jump]").count(), 0),
          ctx.holds("the canvas has the focus again", isBack, String(isBack)),
        ]);

        const jumped = nameOf(JUMPED);
        await page.keyboard.press("ControlOrMeta+k");
        const field = page.locator("[data-dms-quick-jump-input]");
        await field.waitFor({ timeout: WAIT_MS });
        const isFocused = await field.evaluate((element) => element === document.activeElement);
        const dialogs = await page.locator('[role="dialog"]:visible').count();
        await field.pressSequentially(jumped, { timeout: WAIT_MS });
        await field.press("Enter", { timeout: WAIT_MS });
        await ctx.verify("Cmd or Ctrl and K opens the quick jump alone, and Enter flies the canvas to the row found", [
          ctx.holds("the field has the focus", isFocused, String(isFocused)),
          ctx.equal("dialogs open", dialogs, 1),
          ctx.holds("its card is selected, in view and in the inspector", await landsOn(page, jumped), jumped),
          ctx.equal("the quick jump closed", await page.locator("[data-dms-quick-jump]").count(), 0),
        ]);

        const searched = nameOf(SEARCHED);
        await page.keyboard.press("ControlOrMeta+k");
        await field.waitFor({ timeout: WAIT_MS });
        await field.pressSequentially(searched, { timeout: WAIT_MS });
        const listed = await page.locator("[data-dms-quick-jump-item]").evaluateAll((items) => items.map((item) => item.getAttribute("data-dms-quick-jump-item")));
        await page.locator(`[data-dms-quick-jump-item="composition:${searched}"]`).click({ timeout: WAIT_MS });
        await ctx.verify("a composition is found by its name alone, and a click on its row flies the canvas to it", [
          ctx.equal("rows found", JSON.stringify(listed), JSON.stringify([`composition:${searched}`])),
          ctx.holds("its card is selected, in view and in the inspector", await landsOn(page, searched), searched),
        ]);
      } finally {
        rmSync(join(root, "mockups", mockup), { recursive: true, force: true });
        for (let index = 0; index < COUNT; index += 1) rmSync(join(root, "design", "components", `${nameOf(index)}.json`), { force: true });
      }
    },
  },
];
