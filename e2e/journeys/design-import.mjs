import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fieldOf } from "../mcp-bridge.mjs";
import { editDesignDirectly } from "./design-system/disk.mjs";
import { MODE_TIMEOUT_MS, openDesignMode, status } from "./design-system/mode.mjs";
import { compiledPages, writeSpec } from "./mockups/spec.mjs";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 */

const SHADCN = `:root {
  --radius: 0.625rem;
  --background: #ffffff;
  --foreground: #0a0a0a;
  --popover: #ffffff;
  --primary: #171717;
  --primary-foreground: #fafafa;
  --secondary: #f5f5f5;
  --muted: #f5f5f5;
  --muted-foreground: #737373;
  --destructive: #e7000b;
  --border: #e5e5e5;
}
.dark {
  --background: #0a0a0a;
  --primary: #e5e5e5;
}
`;

/**
 * The palette `design/theme.json` points the primary role at, or null when there is no file.
 *
 * @param {string} root
 */
function primaryOnDisk(root) {
  const file = join(root, "design", "theme.json");
  return existsSync(file) ? fieldOf(fieldOf(JSON.parse(readFileSync(file, "utf8")), "roles"), "primary") : null;
}

/** The mockup editor's Design system mode, starting from a theme imported through its mapping screen. */
export const journeys = [
  {
    id: "design-system-mode-imports-a-theme-then-undoes-it",
    frontend: "dev",
    backend: "dev",
    title: "the mockup editor's Design system mode imports a shadcn theme through its mapping screen, writes nothing before Apply, writes it in one history entry, and one undo takes it back",
    entryPoint: "/mockup?name=<mockup>, Design system mode, Start from, Tailwind or shadcn CSS, with mockups/settings.json in Direct mode",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      const name = "design-import";
      editDesignDirectly(root);
      writeSpec(ctx, name, { title: "Design import", pages: [{ id: "home", title: "Home", tree: [{ type: "KpiCard", options: { title: "Revenue" } }] }] });
      try {
        await ctx.verify("the mockup compiles", [ctx.equal("pages", await compiledPages(ctx, name, 1), 1)], { critical: true });
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        await tab.goto(`/mockup?name=${name}&page=home`);
        await openDesignMode(tab.page);
        await tab.page.locator("[data-dms-design-starts-open]").click();
        await tab.page.locator('[data-dms-design-start="import-tailwind"]').click();
        await tab.page.locator("[data-dms-design-import-paste]").fill(SHADCN);
        await tab.page.locator("[data-dms-design-import-read]").click();
        await tab.page.waitForSelector('[data-dms-design-import-row="--primary"]', { timeout: MODE_TIMEOUT_MS });
        const mapped = await tab.page.evaluate(() => ({
          rows: document.querySelectorAll("[data-dms-design-import-row]").length,
          confidence: document.querySelectorAll("[data-dms-design-import-confidence]").length,
          after: document.querySelector("[data-dms-design-start-board]")?.getAttribute("data-dms-design-start-board"),
        }));
        await ctx.verify(
          "the mapping screen lists the values with their confidence and draws the after side, with nothing written",
          [ctx.holds("rows", mapped.rows > 5, mapped.rows), ctx.equal("confidence per row", mapped.confidence, mapped.rows), ctx.equal("board", mapped.after, "after"), ctx.equal("design/theme.json", primaryOnDisk(root), null)],
          { critical: true },
        );

        await tab.page.locator("[data-dms-design-start-apply]").click();
        const written = await status(tab.page, "Written");
        await ctx.verify("Apply writes the import to design/ in one entry", [ctx.holds("the status says written", written, "status"), ctx.equal("roles.primary", primaryOnDisk(root), "primary")]);

        await tab.page.locator("[data-dms-canvas-undo]:visible").click();
        const undone = await status(tab.page, "Undone");
        await ctx.verify("one undo takes the whole import back", [ctx.holds("the status says undone", undone, "status"), ctx.equal("roles.primary", primaryOnDisk(root), undefined)]);
      } finally {
        rmSync(join(root, "design"), { recursive: true, force: true });
        rmSync(join(root, "mockups", name), { recursive: true, force: true });
        rmSync(join(root, "mockups", "settings.json"), { force: true });
      }
    },
  },
];
