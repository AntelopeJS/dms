import { rmSync } from "node:fs";
import { join } from "node:path";
import { compiledPages, writeDefinition, writeSpec } from "./mockups/spec.mjs";
import { selectOnCanvas } from "./design-system/canvas.mjs";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 * @typedef {import("@playwright/test").Page} Page
 */

const WAIT_MS = 30_000;
const COUNT = 24;
const PILLS = 6;
const TILE_ZOOM = 0.35;
const ZOOMS = [1, 0.5, 0.37, 0.3, 0.15, 0.07];
const PREFIXES = ["kpi", "order", "customer", "loyalty", "stock", "support"];
/** A desktop window. */
const DESKTOP = { width: 1920, height: 1080 };

const LONG = "e2e-support-sla-breaches-by-region-and-quarters-with-escalations";

/** @param {number} index */
const nameOf = (index) => (index === COUNT - 1 ? LONG : `e2e-${PREFIXES[index % PREFIXES.length]}-${String(index).padStart(2, "0")}`);

/** @param {number} index */
function definitionOf(index) {
  const header = { component: "DmsSectionHeader", props: { title: `Section ${index}`, size: "card" } };
  const pill = { component: "DmsStatusPill", props: { label: "Gold", tone: "success" } };
  return { tree: { component: "DmsCardPanel", props: { padded: true }, children: index < PILLS ? [header, pill] : [header] } };
}

const SPEC = {
  title: "Components grid",
  pages: [{ id: "home", title: "Home", tree: [0, 7, 13].map((index) => ({ type: "Composition", options: { uses: nameOf(index) } })) }],
};

/** @param {Page} page */
const zoomOf = (page) =>
  page.evaluate(() => parseFloat(getComputedStyle(document.querySelector("[data-dms-components-world]") ?? document.body).getPropertyValue("--dms-zoom")) || 1);

/** @param {number} zoom @param {number} target */
const isAtZoom = (zoom, target) => Math.abs(zoom - target) / target < 0.03;

/**
 * Zooms the canvas with Ctrl and the wheel until it is within 3% of `target`.
 *
 * @param {Page} page
 * @param {number} target
 */
async function zoomTo(page, target) {
  for (let step = 0; step < 600; step += 1) {
    const now = await zoomOf(page);
    if (isAtZoom(now, target)) return now;
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, now > target ? (now - target > 0.1 ? 20 : 3) : -3);
    await page.keyboard.up("Control");
  }
  return zoomOf(page);
}

/**
 * The labels and titles drawn on the canvas, and how many overlap another one or a card that is not their own.
 *
 * @param {Page} page
 */
const collisions = (page) =>
  page.evaluate(() => {
    /** @param {Element} element */
    const boxOf = (element) => element.getBoundingClientRect();
    const labels = [...document.querySelectorAll("[data-dms-components-world] [data-dms-canvas-label]")]
      .filter((element) => element.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
      .map((element) => ({ element, box: boxOf(element) }))
      .filter(({ box }) => box.width > 0 && box.height > 0);
    const bodies = [...document.querySelectorAll("[data-dms-component-card-body]")].map((element) => ({ element, box: boxOf(element) }));
    /**
     * @param {DOMRect} a
     * @param {DOMRect} b
     */
    const overlap = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    let onLabel = 0;
    let onCard = 0;
    for (const [index, label] of labels.entries()) {
      onLabel += labels.slice(index + 1).filter((other) => overlap(label.box, other.box) > 1).length;
      const own = label.element.closest("[data-dms-component-card]");
      onCard += bodies.filter((body) => !own?.contains(body.element) && overlap(label.box, body.box) > 1).length;
    }
    /** @param {Element} tile */
    const textBoxOf = (tile) => {
      const name = tile.querySelector("[data-dms-canvas-tile-name]");
      if (name) return boxOf(name);
      const range = document.createRange();
      range.selectNodeContents(tile);
      return range.getBoundingClientRect();
    };
    const overflowing = [...document.querySelectorAll("[data-dms-canvas-tile]")].filter((tile) => {
      if (!tile.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
      const inner = textBoxOf(tile);
      const outer = boxOf(tile);
      return inner.top < outer.top - 1 || inner.bottom > outer.bottom + 1 || inner.left < outer.left - 1 || inner.right > outer.right + 1;
    }).length;
    return { labels: labels.length, onLabel, onCard, tiles: document.querySelectorAll("[data-dms-canvas-tile]").length, overflowing };
  });

/** The project's compositions on the Design system canvas: a grid of cards, no label collision at any zoom, name tiles, reach from data. */
export const journeys = [
  {
    id: "components-mode-lays-the-compositions-out-in-a-grid",
    frontend: "dev",
    backend: "dev",
    title: "the Design system tab opens on the board and every lane at once, lays 24 compositions out whole five to a row, draws no label or title over another at any zoom, shows name tiles below the tile zoom, and tints a composition reached by a badge change from its tree, off screen ones counted",
    entryPoint: "/studio/<mockup>?mode=design",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      const mockup = "components-grid";
      for (let index = 0; index < COUNT; index += 1) writeDefinition(ctx, nameOf(index), definitionOf(index));
      writeSpec(ctx, mockup, SPEC);
      try {
        await ctx.verify("the mockup compiles", [ctx.equal("pages", await compiledPages(ctx, mockup, 1), 1)], { critical: true });
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        await tab.page.setViewportSize(DESKTOP);
        await tab.goto(`/studio/${mockup}?mode=design`);
        const card = tab.page.locator("[data-dms-project-grid] [data-dms-component-card]");
        await card.first().waitFor({ timeout: WAIT_MS });
        await tab.page.waitForTimeout(1500);

        const layout = await tab.page.evaluate(() => {
          const cards = [...document.querySelectorAll("[data-dms-project-grid] [data-dms-component-card]")];
          const firstTop = cards[0]?.getBoundingClientRect().top;
          const view = document.querySelector("[data-dms-components-viewport]")?.getBoundingClientRect();
          /** @param {string} selector */
          const shown = (selector) => {
            const box = document.querySelector(selector)?.getBoundingClientRect();
            return !!box && !!view && box.right > view.left && box.left < view.right && box.bottom > view.top && box.top < view.bottom;
          };
          const lanes = ["atom", "molecule", "organism", "project"].map((lane) => shown(`[data-dms-components-lane="${lane}"]`));
          const zoom = parseFloat(getComputedStyle(document.querySelector("[data-dms-components-world]") ?? document.body).getPropertyValue("--dms-zoom")) || 1;
          return { cards: cards.length, firstRow: cards.filter((entry) => entry.getBoundingClientRect().top === firstTop).length, board: shown("[data-dms-design-frame]"), lanes, zoom, tiles: document.querySelectorAll("[data-dms-canvas-tile]").length };
        });
        await ctx.verify(
          "the canvas opens on the board and every lane at once, the compositions as name tiles, five to a row",
          [
            ctx.equal("composition cards", layout.cards, COUNT),
            ctx.equal("cards in the first row", layout.firstRow, 5),
            ctx.holds("the board is in view", layout.board, JSON.stringify(layout)),
            ctx.holds("every lane is in view", layout.lanes.every(Boolean), JSON.stringify(layout)),
            ctx.holds("under the tile zoom, so a name tile each", layout.zoom < TILE_ZOOM && layout.tiles >= COUNT, JSON.stringify(layout)),
          ],
          { critical: true },
        );

        const view = await tab.page.locator("[data-dms-components-viewport]").boundingBox();
        await tab.page.mouse.move((view?.x ?? 0) + (view?.width ?? 0) / 2, (view?.y ?? 0) + (view?.height ?? 0) / 3);
        const seen = [];
        for (const target of ZOOMS) {
          const zoom = await zoomTo(tab.page, target);
          seen.push({ target, isReached: isAtZoom(zoom, target), zoom: +zoom.toFixed(3), ...(await collisions(tab.page)) });
        }
        await ctx.verify("no label or title runs into another, or into a card not its own, at any zoom; below the tile zoom every composition is a name tile and no label shows", [
          ctx.holds("the canvas reached every zoom", seen.every((row) => row.isReached), JSON.stringify(seen)),
          ctx.equal("label on label", seen.reduce((sum, row) => sum + row.onLabel, 0), 0),
          ctx.equal("label on another card", seen.reduce((sum, row) => sum + row.onCard, 0), 0),
          ctx.holds("labels show above the tile zoom", seen.filter((row) => row.zoom >= TILE_ZOOM).every((row) => row.labels > COUNT), JSON.stringify(seen)),
          ctx.holds("tiles and lane titles alone below it", seen.filter((row) => row.zoom < TILE_ZOOM).every((row) => row.tiles >= COUNT && row.labels <= 4), JSON.stringify(seen)),
          ctx.equal("tile names past their tile, the 64-character one included", seen.reduce((sum, row) => sum + row.overflowing, 0), 0),
        ]);

        await selectOnCanvas(tab.page, '[data-dms-component-card="badges"]');
        await tab.page.locator("[data-dms-tuner-rung=atom]").hover({ timeout: WAIT_MS });
        const reached = await tab.page
          .waitForFunction((count) => document.querySelectorAll('[data-dms-project-grid] [data-reached]').length === count, PILLS, { timeout: WAIT_MS })
          .then(
            () => true,
            () => false,
          );
        const offscreen = ((await tab.page.locator("[data-dms-tuner-offscreen]").textContent({ timeout: WAIT_MS }).catch(() => "")) ?? "").trim();
        await ctx.verify("All badges tints every composition that draws a pill, from its tree, and counts the ones off screen", [
          ctx.holds("six compositions reached", reached, String(await tab.page.locator("[data-dms-project-grid] [data-reached]").count())),
          ctx.holds("the off-screen count holds them", Number.parseInt(offscreen.replace(/\D+/g, ""), 10) >= PILLS, offscreen),
        ]);
      } finally {
        rmSync(join(root, "mockups", mockup), { recursive: true, force: true });
        for (let index = 0; index < COUNT; index += 1) rmSync(join(root, "design", "components", `${nameOf(index)}.json`), { force: true });
      }
    },
  },
];
