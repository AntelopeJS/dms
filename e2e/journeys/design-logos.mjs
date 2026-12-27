import { existsSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { MODE_TIMEOUT_MS, openDesignMode } from "./design-system/mode.mjs";
import { compiledPages, writeSpec } from "./mockups/spec.mjs";
import { PREVIEW_PATH } from "./mockups/preview.mjs";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 */

const NAME = "logo-sidebar";
const SYSTEM = "logo-system";
const LOGO = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="40" viewBox="0 0 160 40"><rect width="40" height="40" rx="8" fill="#0a7fc0"/><text x="50" y="28" font-family="Arial" font-size="22" fill="#14213d">Helio</text></svg>',
);
const SYSTEM_LOGO = new RegExp(`/@dms-design/systems/${SYSTEM}/brand/default-light-[\\w-]+\\.svg$`);
const STORED_LOGO = /^default-light-[\w-]+\.svg$/;

/**
 * The files of the `brand/` folder under `folder`, none when it does not exist.
 *
 * @param {string} folder
 */
const brandFiles = (folder) => (existsSync(join(folder, "brand")) ? readdirSync(join(folder, "brand")) : []);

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
    await new Promise((resolve) => setTimeout(resolve, 250));
    seen = read();
  }
  return seen;
}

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

/** The logos of a design system the mockup uses without it being the platform one, in the sidebar of the page the editor previews. */
export const journeys = [
  {
    id: "an-uploaded-logo-shows-in-the-previewed-pages-sidebar",
    frontend: "dev",
    backend: "dev",
    title: "the full logo uploaded in the Design system tab of a mockup on a system that is not the platform one lands in that system and loads in the sidebar of the previewed page from its served path, and the folded sidebar draws it too",
    entryPoint: "/studio/<mockup>, Design system tab, the full logo's light tile, then Pages",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      const system = join(root, "design-systems", SYSTEM);
      writeSpec(ctx, NAME, { title: "Logo sidebar", design: SYSTEM, pages: [{ id: "home", title: "Home", tree: [{ type: "KpiCard", options: { title: "Revenue" } }] }] });
      try {
        const made = await ctx.api("POST a design system", { method: "POST", path: "/api/mockup-design/systems", body: { name: SYSTEM } });
        await ctx.verify("the mockup compiles, and the system it names exists apart from design/", [ctx.status(made, 200), ctx.equal("pages", await compiledPages(ctx, NAME, 1), 1), ctx.holds("the system's folder", existsSync(system), system)], { critical: true });
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        await tab.goto(`/studio/${NAME}?page=home`);
        await openDesignMode(tab.page);

        await tab.page.locator('[data-dms-design-logo] [data-dms-design-logo-drop="default.light"] input[type="file"]').setInputFiles({ name: "helio.svg", mimeType: "image/svg+xml", buffer: LOGO });
        const tiles = ['[data-dms-design-logo] [data-dms-design-logo-tile="default.light"] img', '[data-dms-design-group="logos"] [data-dms-design-logo-tile="default.light"] img'];
        for (const tile of tiles) await tab.page.locator(tile).waitFor({ timeout: MODE_TIMEOUT_MS }).catch(() => undefined);
        const stored = await settles(() => brandFiles(system).some((file) => STORED_LOGO.test(file)), true);
        await ctx.verify("the upload is written to the mockup's system, not to design/, and the full logo's tile and the board show it", [
          ctx.holds("a light logo file in design-systems/<name>/brand/", stored, JSON.stringify(brandFiles(system))),
          ctx.equal("design/brand files", brandFiles(join(root, "design")).length, 0),
          ctx.equal("the panel's full light tile draws a file", await tab.page.locator(tiles[0]).count(), 1),
          ctx.equal("the board's full light tile draws a file", await tab.page.locator(tiles[1]).count(), 1),
        ]);

        await tab.page.locator('[data-dms-mockup-mode-switch] [role="radio"]', { hasText: "Diagram" }).click();
        const full = await drawsLogo(tab.page, SYSTEM_LOGO);
        await ctx.verify("the sidebar of the previewed page draws the uploaded logo as a loaded image, not the alt text of a broken one (a system URL the frame cannot load, or a logo the frame never swaps in, fails it)", [
          ctx.holds("an image of the system's logo loaded in the frame", full.drawn, JSON.stringify(full.seen)),
        ]);

        const frame = tab.page.frames().find((candidate) => candidate.url().includes(PREVIEW_PATH));
        await frame?.getByRole("button", { name: "Collapse sidebar" }).click();
        const isFolded = await frame
          ?.getByRole("button", { name: "Expand sidebar" })
          .waitFor({ timeout: MODE_TIMEOUT_MS })
          .then(
            () => true,
            () => false,
          );
        const folded = await drawsLogo(tab.page, SYSTEM_LOGO);
        await ctx.verify("the folded sidebar of the previewed page draws the full logo, the DMS icon gone (a folded slot left to the project's logo fails it)", [
          ctx.holds("the sidebar folded", isFolded, "the Expand sidebar button"),
          ctx.holds("the system's logo loaded in the rail", folded.drawn, JSON.stringify(folded.seen)),
          ctx.holds("no DMS icon in the rail", !folded.seen.some((image) => image.src.includes("/images/antelope-logo/icon")), JSON.stringify(folded.seen)),
        ]);
      } finally {
        rmSync(join(root, "mockups", NAME), { recursive: true, force: true });
        rmSync(join(root, "design-systems"), { recursive: true, force: true });
        rmSync(join(root, ".antelope", "design-history"), { recursive: true, force: true });
      }
    },
  },
];
