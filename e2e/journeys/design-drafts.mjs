import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fieldOf } from "../mcp-bridge.mjs";
import { compiledPages, writeSpec } from "./mockups/spec.mjs";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 */

const MODE_TIMEOUT_MS = 30_000;

/**
 * The palette a `theme.json` under `folder` points the secondary role at, or null when there is no file.
 *
 * @param {string} folder
 */
function secondaryIn(folder) {
  const file = join(folder, "theme.json");
  return existsSync(file) ? (fieldOf(fieldOf(JSON.parse(readFileSync(file, "utf8")), "roles"), "secondary") ?? null) : null;
}

/**
 * Waits until `check` holds in the page, or the mode timeout passes.
 *
 * @param {import("@playwright/test").Page} page
 * @param {() => boolean} check
 */
const eventually = (page, check) =>
  page.waitForFunction(check, undefined, { timeout: MODE_TIMEOUT_MS }).then(
    () => true,
    () => false,
  );

/** A mockup's draft of the design system, the editor's default way of writing it. */
export const journeys = [
  {
    id: "design-system-mode-keeps-a-change-in-the-mockup-draft-and-applies-it",
    frontend: "dev",
    backend: "dev",
    title: "the mockup editor's Design system mode keeps a role's palette in the mockup's draft, design/ untouched, and Apply writes it to design/ as one entry undo takes back",
    entryPoint: "/mockup?name=<mockup>, Design system mode, Draft mode (the default)",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      const name = "design-draft";
      const draft = join(root, "mockups", name, "design-draft");
      writeSpec(ctx, name, { title: "Design draft", pages: [{ id: "home", title: "Home", tree: [{ type: "KpiCard", options: { title: "Revenue" } }] }] });
      try {
        await ctx.verify("the mockup compiles", [ctx.equal("pages", await compiledPages(ctx, name, 1), 1)], { critical: true });
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        await tab.goto(`/mockup?name=${name}&page=home`);
        await tab.page.locator('[data-dms-mockup-mode-switch] [role="radio"]', { hasText: "Design system" }).click();
        await tab.page.waitForSelector("[data-dms-design-board]", { timeout: MODE_TIMEOUT_MS });

        await tab.page.locator('[data-dms-design-role-row="secondary"] button[aria-expanded]').click();
        await tab.page.locator('[data-dms-design-role-row="secondary"] [data-dms-design-palette="rose"]').click();
        const kept = await eventually(tab.page, () => document.querySelector("[data-dms-design-status]")?.textContent?.trim().startsWith("Kept in this mockup's draft") === true);
        await ctx.verify(
          "picking a palette keeps it in the mockup's draft, and design/ does not change",
          [
            ctx.holds("the status says kept in the draft", kept, "status"),
            ctx.equal("roles.secondary in the draft", secondaryIn(draft), "rose"),
            ctx.equal("roles.secondary in design/", secondaryIn(join(root, "design")), null),
            ctx.holds("the draft chip shows", await tab.page.locator("[data-dms-design-draft-chip]").isVisible(), "chip"),
          ],
          { critical: true },
        );

        await tab.page.locator("[data-dms-design-draft-chip]").click();
        await tab.page.locator("[data-dms-design-draft-apply]").click();
        const applied = await eventually(tab.page, () => document.querySelector("[data-dms-design-draft-chip]") === null);
        await ctx.verify("Apply writes the draft to design/ and removes it", [
          ctx.holds("the chip is gone", applied, "chip"),
          ctx.equal("roles.secondary in design/", secondaryIn(join(root, "design")), "rose"),
          ctx.equal("the draft folder", existsSync(draft), false),
        ]);

        await tab.page.locator("[data-dms-canvas-undo]:visible").click();
        const restored = await eventually(tab.page, () => document.querySelector("[data-dms-design-draft-chip]") !== null);
        await ctx.verify("undo takes the apply back: design/ as it was, the draft again", [
          ctx.holds("the chip is back", restored, "chip"),
          ctx.equal("roles.secondary in design/", secondaryIn(join(root, "design")), null),
          ctx.equal("roles.secondary in the draft", secondaryIn(draft), "rose"),
        ]);
      } finally {
        rmSync(join(root, "design"), { recursive: true, force: true });
        rmSync(join(root, "mockups", name), { recursive: true, force: true });
        rmSync(join(root, ".antelope", "design-drafts"), { recursive: true, force: true });
      }
    },
  },
];
