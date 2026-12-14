import { rmSync } from "node:fs";
import { join } from "node:path";
import { compiledPages, writeDefinition, writeSpec } from "./mockups/spec.mjs";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 * @typedef {import("@playwright/test").Page} Page
 */

const WAIT_MS = 30_000;
const PILL = "e2e-focus-pill";
const HEADER = "e2e-focus-header";
const DEFINITIONS = {
  [PILL]: { tree: { component: "DmsCardPanel", props: { padded: true }, children: [{ component: "DmsStatusPill", props: { label: "Gold", tone: "success" } }] } },
  [HEADER]: { tree: { component: "DmsCardPanel", props: { padded: true }, children: [{ component: "DmsSectionHeader", props: { title: "Loyalty", size: "card" } }] } },
};
/** @param {string} name */
const use = (name) => ({ type: "Composition", options: { uses: name } });
const SPEC = {
  title: "Components focus",
  pages: [
    { id: "home", title: "Home", tree: [use(PILL), use(HEADER)] },
    { id: "orders", title: "Orders", tree: [use(PILL)] },
  ],
};

/** @param {Page} page */
const center = (page) => page.locator("[data-dms-focus-center]").getAttribute("data-dms-focus-center", { timeout: WAIT_MS }).catch(() => null);

/**
 * @param {Page} page
 * @param {number} at
 */
const column = (page, at) => page.locator(`[data-dms-focus-column="${at}"] [data-dms-focus-node]`).evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-dms-focus-node")));

/** @param {Page} page */
const focusQuery = (page) => new URL(page.url()).searchParams.get("focus");

/**
 * @param {Page} page
 * @param {string} key
 */
async function press(page, key) {
  await page.keyboard.press(key);
  await page.waitForTimeout(300);
}

/** Focus on the Design system canvas: entered with a double click and with Enter, links followed with the arrows, the path walked with Alt, every step each way with no depth control, the URL, and Escape back to the Overview. */
export const journeys = [
  {
    id: "components-mode-focus-follows-links",
    frontend: "dev",
    backend: "dev",
    title: "the Design system tab opens Focus on a composition with a double click, its parts on the left and no page or mockup anywhere, follows links with the arrows, walks the path with Alt and the arrows, shows every step each way with no depth control, keeps the node in focus across a reload, returns to the Overview with Escape on the node it was on, and opens Focus on an organism with Enter",
    entryPoint: "/mockup?name=<mockup>&mode=design",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      const mockup = "components-focus";
      for (const [name, definition] of Object.entries(DEFINITIONS)) writeDefinition(ctx, name, definition);
      writeSpec(ctx, mockup, SPEC);
      try {
        await ctx.verify("the mockup compiles", [ctx.equal("pages", await compiledPages(ctx, mockup, 2), 2)], { critical: true });
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        await tab.goto(`/mockup?name=${mockup}&mode=design`);
        const { page } = tab;
        const card = page.locator(`[data-dms-component-card="composition:${PILL}"]`);
        await card.waitFor({ timeout: WAIT_MS });
        await page.waitForTimeout(1500);

        await card.dispatchEvent("dblclick");
        await ctx.verify(
          "a double click opens Focus on the composition, its parts on the left, no page on the right, the node in the URL",
          [
            ctx.equal("node in focus", await center(page), `composition:${PILL}`),
            ctx.equal("parts", JSON.stringify(await column(page, -1)), JSON.stringify(["cards", "statuses"])),
            ctx.equal("users", JSON.stringify(await column(page, 1)), JSON.stringify([])),
            ctx.equal("URL", focusQuery(page), `composition:${PILL}`),
          ],
          { critical: true },
        );

        await page.locator("[data-dms-focus-stage]").focus();
        await press(page, "ArrowRight");
        const right = await center(page);
        await press(page, "ArrowLeft");
        const left = await center(page);
        await press(page, "ArrowDown");
        const down = await center(page);
        await press(page, "ArrowRight");
        const back = await center(page);
        await press(page, "ArrowLeft");
        await press(page, "ArrowDown");
        const sibling = await center(page);
        await press(page, "Alt+ArrowLeft");
        const historyBack = await center(page);
        await press(page, "Alt+ArrowRight");
        const historyForward = await center(page);
        await ctx.verify("Right stays on a node no component uses, Left and Right follow links, Down steps through the column, a step back the way it came is a step of the path, and Alt with the arrows walks the path", [
          ctx.equal("Right with no user", right, `composition:${PILL}`),
          ctx.equal("Left", left, "cards"),
          ctx.equal("Down", down, "statuses"),
          ctx.equal("Right back along the link", back, `composition:${PILL}`),
          ctx.equal("Left then Down", sibling, "statuses"),
          ctx.equal("Alt+Left", historyBack, `composition:${PILL}`),
          ctx.equal("Alt+Right", historyForward, "statuses"),
        ]);

        const near = await column(page, 1);
        const far = await column(page, 2);
        const drawnIds = await page.locator("[data-dms-focus-node]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-dms-focus-node") ?? ""));
        await ctx.verify("every step shows with no depth control, components only", [
          ctx.holds("the composition uses Status", near.includes(`composition:${PILL}`), JSON.stringify(near)),
          ctx.holds("no page and no other mockup is a node", [...far, ...drawnIds].every((id) => !id.startsWith("page:") && !id.startsWith("mockup:")), JSON.stringify([...far, ...drawnIds])),
        ]);

        const scaleOf = () => page.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector("[data-dms-focus-stage] [data-dms-canvas-world]")).transform).a);
        const framed = await scaleOf();
        await page.locator("[data-dms-canvas-zoom-in]").click();
        await page.waitForTimeout(600);
        const drawn = await page.evaluate(() => {
          const nodes = [...document.querySelectorAll("[data-dms-focus-stage] [data-dms-focus-node]")].map((node) => node.getBoundingClientRect());
          const paths = [...document.querySelectorAll("[data-dms-focus-stage] svg path")].filter((path) => !path.closest("marker")).map((path) => path.getBoundingClientRect());
          const world = document.querySelector("[data-dms-focus-stage] [data-dms-canvas-world]");
          return {
            scale: new DOMMatrix(getComputedStyle(world).transform).a,
            paths: paths.length,
            left: Math.min(...nodes.map((rect) => rect.left)),
            right: Math.max(...nodes.map((rect) => rect.right)),
            reach: paths.every((rect) => rect.left >= Math.min(...nodes.map((node) => node.left)) - 2 && rect.right <= Math.max(...nodes.map((node) => node.right)) + 2),
          };
        });
        await ctx.verify("zooming Focus with the toolbar scales the cards and their links together", [
          ctx.holds("the world is zoomed in past the framing", drawn.scale > framed, `${framed} -> ${drawn.scale}`),
          ctx.holds("links are drawn", drawn.paths > 0, String(drawn.paths)),
          ctx.holds("every link stays between the outer edges of the cards", drawn.reach, `${drawn.left}..${drawn.right}`),
        ]);

        await page.reload();
        await ctx.verify("a reload restores Focus on the same node",[ctx.equal("node in focus", await center(page), "statuses")]);

        await page.locator("[data-dms-focus-stage]").focus();
        await press(page, "Escape");
        const selected = await page.locator("[data-dms-components-world] [data-dms-component-card][data-selected]").first().getAttribute("data-dms-component-card", { timeout: WAIT_MS }).catch(() => null);
        await ctx.verify("Escape returns to the Overview on the node it was on", [
          ctx.equal("Focus views", await page.locator("[data-dms-focus-view]").count(), 0),
          ctx.equal("selected card", selected, "statuses"),
          ctx.equal("URL", focusQuery(page), null),
        ]);

        await page.locator('[data-dms-component-card="block:PageToolbar"]').dispatchEvent("click");
        await page.waitForTimeout(800);
        await page.locator("[data-dms-components-viewport]").focus();
        await press(page, "Enter");
        const parts = await column(page, -1);
        await ctx.verify("Enter opens Focus on the selected organism, its molecules before its atoms", [
          ctx.equal("node in focus", await center(page), "block:PageToolbar"),
          ctx.equal("first part", parts[0], "block:LiveToggle"),
        ]);
      } finally {
        rmSync(join(root, "mockups", mockup), { recursive: true, force: true });
        for (const name of Object.keys(DEFINITIONS)) rmSync(join(root, "design", "components", `${name}.json`), { force: true });
      }
    },
  },
];
