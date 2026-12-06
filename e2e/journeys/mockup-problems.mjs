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
 * What each row of the Problems menu draws: its text lines and how many lines each one wraps to.
 *
 * @param {import("playwright-core").Page} page
 */
function problemRows(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('[data-dms-mockup-problem="error"]')].map((row) => {
      const leaves = [...row.querySelectorAll("*")].filter((element) => element.children.length === 0 && (element.textContent ?? "").trim() !== "");
      return leaves.map((leaf) => {
        const style = getComputedStyle(leaf);
        const lineHeight = Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize) * 1.5;
        return { text: (leaf.textContent ?? "").trim(), lines: Math.round(leaf.getBoundingClientRect().height / lineHeight) };
      });
    }),
  );
}

/** The Problems menu of an error-holding mockup. */
export const journeys = [
  {
    id: "mockup-problems-rows-stay-on-one-line",
    title: "the Problems menu lists an error from an unknown module, an unknown block type and an invalid value, each on one line with a short title and hint",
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
      await page.locator('[data-dms-mockup-problem="error"]').first().waitFor({ timeout: MENU_TIMEOUT_MS });
      const rows = await problemRows(page);
      await ctx.verify("every error row is one short line", [
        ctx.equal("the error rows", rows.length, ERRORS),
        ...rows.flatMap((row, index) => row.map(({ text, lines }) => ctx.holds(`row ${index + 1} draws "${text}" on one line`, lines <= 1, `${lines} lines`))),
      ]);
    },
  },
];
