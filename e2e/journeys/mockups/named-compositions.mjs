import { fieldOf, itemsOf } from "../../mcp-bridge.mjs";
import { PREVIEW_PATH } from "./preview.mjs";
import { compiledPages, writeDefinition, writeSpec } from "./spec.mjs";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 */

const DRAW_TIMEOUT_MS = 30_000;
const POLL_MS = 500;

/** The mockup whose two pages use one named composition. */
const NAMED_MOCKUP = "named-compositions";
const BANNER = "loyalty-banner";
/** What the edit of the definition adds to every instance. */
const TIER = /gold tier/i;

/**
 * The loyalty banner: a card with a header whose title is a prop, and a pill once it is edited.
 *
 * @param {boolean} edited
 */
function bannerOf(edited) {
  const header = { component: "DmsSectionHeader", props: { title: "$props.title" } };
  const pill = { component: "DmsStatusPill", props: { label: "Gold tier", tone: "warning" } };
  return {
    props: { title: { default: "Loyalty programme" } },
    tree: { component: "DmsCardPanel", children: edited ? [header, pill] : [header] },
  };
}

/**
 * The text of the viewer's preview frame once `accept` takes it, or the last one read.
 *
 * @param {import("playwright-core").Page} page
 * @param {(text: string) => boolean} accept
 */
async function frameText(page, accept) {
  const deadline = Date.now() + DRAW_TIMEOUT_MS;
  let text = "";
  while (Date.now() < deadline) {
    const frame = page.frames().find((candidate) => candidate.url().includes(PREVIEW_PATH));
    text = frame ? await frame.evaluate(() => document.body.innerText).catch(() => "") : "";
    if (accept(text)) return text;
    await page.waitForTimeout(POLL_MS / 10);
  }
  return text;
}

/** A named composition of the development-only mockup engine, used by two pages. */
export const journeys = [
  {
    id: "mockup-instances-follow-their-definition",
    title: "two pages that use one named composition both draw it, and both follow an edit of its definition without a reload, each keeping its own props",
    entryPoint: `/mockup?name=${NAMED_MOCKUP}`,
    backend: "dev",
    async run(/** @type {Ctx} */ ctx) {
      writeDefinition(ctx, BANNER, bannerOf(false));
      const instance = (/** @type {Record<string, unknown>} */ props) => ({ type: "Composition", options: { uses: BANNER, props } });
      writeSpec(ctx, NAMED_MOCKUP, {
        title: "Named compositions",
        pages: [
          { id: "customers", title: "Customers", tree: [instance({})] },
          { id: "dashboard", title: "Dashboard", tree: [instance({ title: "Club members" })] },
        ],
      });
      await compiledPages(ctx, NAMED_MOCKUP, 2);
      const admin = await ctx.tab("admin");
      await admin.signIn("admin");
      const viewers = [];
      for (const page of ["customers", "dashboard"]) {
        const viewer = await admin.page.context().newPage();
        await viewer.goto(new URL(`/mockup?name=${NAMED_MOCKUP}&page=${page}`, admin.page.url()).href);
        viewers.push(viewer);
      }
      const drawn = (/** @type {RegExp} */ title) => (/** @type {string} */ text) => title.test(text);
      const before = [
        await frameText(viewers[0], drawn(/loyalty programme/i)),
        await frameText(viewers[1], drawn(/club members/i)),
      ];
      for (const viewer of viewers) {
        const frame = viewer.frames().find((candidate) => candidate.url().includes(PREVIEW_PATH));
        await frame?.evaluate(() => Object.assign(window, { notReloaded: true }));
      }
      const started = Date.now();
      writeDefinition(ctx, BANNER, bannerOf(true));
      const after = await Promise.all(viewers.map((viewer) => frameText(viewer, (text) => TIER.test(text))));
      const followMs = Date.now() - started;
      const kept = [];
      for (const viewer of viewers) {
        const frame = viewer.frames().find((candidate) => candidate.url().includes(PREVIEW_PATH));
        kept.push(frame ? await frame.evaluate(() => "notReloaded" in window) : false);
      }
      for (const viewer of viewers) await viewer.close();
      const history = await ctx.api("GET the definition's history", { method: "GET", path: `/api/mockup-components/${BANNER}/history` });
      await ctx.verify("both instances draw the definition, each with its own title", [
        ctx.holds("Customers draws the default title", /loyalty programme/i.test(before[0] ?? ""), before[0]),
        ctx.holds("Dashboard draws its own title", /club members/i.test(before[1] ?? ""), before[1]),
        ctx.holds("neither draws the pill yet", !before.some((text) => TIER.test(text)), before.join(" | ")),
      ], { critical: true });
      await ctx.verify("both instances follow the edit without a reload, each keeping its title", [
        ctx.holds("Customers draws the pill", TIER.test(after[0] ?? ""), after[0]),
        ctx.holds("Dashboard draws the pill", TIER.test(after[1] ?? ""), after[1]),
        ctx.holds("Dashboard keeps its own title", /club members/i.test(after[1] ?? "") && !/loyalty programme/i.test(after[1] ?? ""), after[1]),
        ctx.equal("neither preview frame reloaded", kept, [true, true]),
        ctx.holds("the edit reached both previews", true, `${followMs} ms`),
        ctx.holds("the definition's history holds both versions", itemsOf(fieldOf(history.body, "versions")).length >= 2, JSON.stringify(history.body)),
      ]);
    },
  },
];
