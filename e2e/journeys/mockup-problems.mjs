import { compiledPages, writeSpec } from "./mockups/spec.mjs";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 */

const MOCKUP = "problems-rows";
const VIEWPORT = { width: 1400, height: 900 };
const MENU_TIMEOUT_MS = 30_000;
/** The errors the spec holds: a module no catalog has, a block type no registry has, and a value a block's schema refuses. */
const ERRORS = 3;

/** The spec of the mockup: one page holding an unknown block type and a KpiCard with a title that is no text, over an unknown module. */
function problemsSpec() {
  return {
    title: "Problems",
    modules: ["dms-members"],
    pages: [
      {
        id: "home",
        title: "Home",
        description: "Home.",
        tree: [
          { type: "NoSuchBlock" },
          { type: "KpiCard", options: { title: 1, staticValue: 3 } },
        ],
      },
    ],
  };
}

/**
 * What each error row of the Health panel draws: its text lines, and whether each one stays inside the row.
 *
 * @param {import("playwright-core").Page} page
 */
function healthRows(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('[data-dms-mockup-health-panel] [data-dms-health-finding="spec-issue"]')].map((row) => {
      const leaves = [...row.querySelectorAll("p")].filter((element) => (element.textContent ?? "").trim() !== "");
      return leaves.map((leaf) => ({ text: (leaf.textContent ?? "").trim(), fits: leaf.scrollWidth <= leaf.clientWidth && leaf.getBoundingClientRect().right <= row.getBoundingClientRect().right }));
    }),
  );
}

/**
 * The text of each error row of the Health panel.
 *
 * @param {import("playwright-core").Page} page
 */
function healthTexts(page) {
  return page
    .locator('[data-dms-mockup-health-panel] [data-dms-health-finding="spec-issue"]')
    .allInnerTexts();
}

/** The Health panel of an error-holding mockup. */
export const journeys = [
  {
    id: "mockup-problems-rows-wrap-in-the-health-panel",
    title: "the Health panel lists an error from an unknown module, an unknown block type and an invalid value, each row readable and wrapped inside the drawer",
    entryPoint: `/mockup?name=${MOCKUP}`,
    backend: "dev",
    async run(/** @type {Ctx} */ ctx) {
      writeSpec(ctx, MOCKUP, problemsSpec());
      const compiled = await compiledPages(ctx, MOCKUP, 1);
      await ctx.verify("the mockup compiled", [ctx.equal("its pages", compiled, 1)], { critical: true });
      const admin = await ctx.tab("admin");
      await admin.signIn("admin");
      const { page } = admin;
      await page.setViewportSize(VIEWPORT);
      await admin.goto(`/mockup?name=${MOCKUP}`);
      await page.locator("[data-dms-mockup-more]").click();
      await page.locator("[data-dms-mockup-health]").click();
      await page.locator('[data-dms-mockup-health-panel] [data-dms-health-finding="spec-issue"]').first().waitFor({ timeout: MENU_TIMEOUT_MS });
      const rows = await healthRows(page);
      const texts = await healthTexts(page);
      await ctx.verify("every error row is readable and stays inside its drawer", [
        ctx.equal("the error rows", rows.length, ERRORS),
        ctx.holds("no row names its place by a JSON pointer", texts.every((text) => !text.includes("/pages/")), texts.join(" | ")),
        ctx.equal("the rows that name a page and a block path in words", texts.filter((text) => text.includes("Home › ")).length, ERRORS - 1),
        ...rows.flatMap((row, index) => row.map(({ text, fits }) => ctx.holds(`row ${index + 1} draws "${text}" inside the drawer`, fits, "overflows the row"))),
      ]);
    },
  },
];
