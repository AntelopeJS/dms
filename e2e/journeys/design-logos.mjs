import { rmSync } from "node:fs";
import { join } from "node:path";
import { MODE_TIMEOUT_MS, openDesignMode, status } from "./design-system/mode.mjs";
import { compiledPages, writeSpec } from "./mockups/spec.mjs";
import { PREVIEW_PATH } from "./mockups/preview.mjs";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 */

const NAME = "logo-sidebar";
const LOGO = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="40" viewBox="0 0 160 40"><rect width="40" height="40" rx="8" fill="#0a7fc0"/><text x="50" y="28" font-family="Arial" font-size="22" fill="#14213d">Helio</text></svg>',
);
const DRAFT_LOGO = new RegExp(`/@dms-design/drafts/${NAME}/brand/default-light-[\\w-]+\\.svg$`);

/**
 * What the preview frame of the page draws as its sidebar's logo: each image's served path and whether it loaded.
 *
 * @param {import("@playwright/test").Page} page
 */
async function sidebarLogos(page) {
  const frame = page.frames().find((candidate) => candidate.url().includes(PREVIEW_PATH));
  if (!frame) return [];
  return frame
    .evaluate(() =>
      [...document.querySelectorAll("img")]
        .filter((image) => image.closest("aside, nav, [data-dms-sidebar]") !== null || image.getAttribute("src")?.includes("/brand/"))
        .map((image) => ({ src: new URL(image.src).pathname, loaded: image.complete && image.naturalWidth > 0 })),
    )
    .catch(() => []);
}

/**
 * Waits until the frame draws `logo` as a loaded image.
 *
 * @param {import("@playwright/test").Page} page
 * @param {RegExp} logo
 */
async function drawsLogo(page, logo) {
  const deadline = Date.now() + MODE_TIMEOUT_MS;
  let seen = await sidebarLogos(page);
  while (!seen.some((image) => logo.test(image.src) && image.loaded) && Date.now() < deadline) {
    await page.waitForTimeout(500);
    seen = await sidebarLogos(page);
  }
  return { drawn: seen.some((image) => logo.test(image.src) && image.loaded), seen };
}

/** The logos of a mockup's draft of the design system, in the sidebar of the page the editor previews. */
export const journeys = [
  {
    id: "an-uploaded-logo-shows-in-the-previewed-pages-sidebar",
    frontend: "dev",
    backend: "dev",
    title: "the full logo uploaded in the mockup editor's Design system mode loads in the sidebar of the previewed page, and the folded sidebar draws it too",
    entryPoint: "/mockup?name=<mockup>, Design system mode, the full logo's light tile, then Pages mode",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      writeSpec(ctx, NAME, { title: "Logo sidebar", pages: [{ id: "home", title: "Home", tree: [{ type: "KpiCard", options: { title: "Revenue" } }] }] });
      try {
        await ctx.verify("the mockup compiles", [ctx.equal("pages", await compiledPages(ctx, NAME, 1), 1)], { critical: true });
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        await tab.goto(`/mockup?name=${NAME}&page=home`);
        await openDesignMode(tab.page);

        await tab.page.locator('[data-dms-design-logo] [data-dms-design-logo-drop="default.light"] input[type="file"]').setInputFiles({ name: "helio.svg", mimeType: "image/svg+xml", buffer: LOGO });
        const kept = await status(tab.page, "Kept in this mockup's draft");
        await ctx.verify("the upload is kept in the mockup's draft, and the full logo's tile and the board show it", [
          ctx.holds("the status says kept in the draft", kept, "status"),
          ctx.equal("the panel's full light tile draws a file", await tab.page.locator('[data-dms-design-logo] [data-dms-design-logo-tile="default.light"] img').count(), 1),
          ctx.equal("the board's full light tile draws a file", await tab.page.locator('[data-dms-design-group="logos"] [data-dms-design-logo-tile="default.light"] img').count(), 1),
        ]);

        await tab.page.locator('[data-dms-mockup-mode-switch] [role="radio"]', { hasText: "Pages" }).click();
        const full = await drawsLogo(tab.page, DRAFT_LOGO);
        await ctx.verify("the sidebar of the previewed page draws the uploaded logo as a loaded image, not the alt text of a broken one (a draft URL the frame cannot load, or a logo the frame never swaps in, fails it)", [
          ctx.holds("an image of the draft's logo loaded in the frame", full.drawn, JSON.stringify(full.seen)),
        ]);

        const frame = tab.page.frames().find((candidate) => candidate.url().includes(PREVIEW_PATH));
        await frame?.getByRole("button", { name: "Collapse sidebar" }).click();
        const folded = await drawsLogo(tab.page, DRAFT_LOGO);
        await ctx.verify("the folded sidebar of the previewed page draws the full logo, the DMS icon gone (a folded slot left to the project's logo fails it)", [
          ctx.holds("the draft's logo loaded in the rail", folded.drawn, JSON.stringify(folded.seen)),
          ctx.holds("no DMS icon in the rail", !folded.seen.some((image) => image.src.includes("/images/antelope-logo/icon")), JSON.stringify(folded.seen)),
        ]);
      } finally {
        rmSync(join(root, "mockups", NAME), { recursive: true, force: true });
        rmSync(join(root, ".antelope", "design-drafts"), { recursive: true, force: true });
      }
    },
  },
];
