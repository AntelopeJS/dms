import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fieldOf } from "../mcp-bridge.mjs";
import { selectOnCanvas } from "./design-system/canvas.mjs";
import { fieldOnDisk, writeRadius } from "./design-system/disk.mjs";
import { compiledPages, writeSpec } from "./mockups/spec.mjs";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 */

const MODE_TIMEOUT_MS = 30_000;

/**
 * @param {import("@playwright/test").Page} page
 */
const reachMarks = (page) =>
  page.evaluate(() => {
    /** @type {Record<string, Record<string, number>>} */
    const byCard = {};
    for (const mark of document.querySelectorAll("[data-dms-canvas-mark=reach]")) {
      const card = mark.closest("[data-dms-component-card]")?.getAttribute("data-dms-component-card") ?? "";
      const kind = mark.getAttribute("data-dms-canvas-mark-for") ?? "";
      byCard[card] = { ...byCard[card], [kind]: (byCard[card]?.[kind] ?? 0) + 1 };
    }
    return byCard;
  });


/**
 * @param {import("@playwright/test").Page} page
 */
async function openDesignSystem(page) {
  await page.locator('[data-dms-mockup-mode-switch] [role="radio"]', { hasText: "Design system" }).click();
  await page.waitForSelector("[data-dms-design-board]", { timeout: MODE_TIMEOUT_MS });
  await page.waitForSelector("[data-dms-component-card]", { timeout: MODE_TIMEOUT_MS });
}


/**
 * @param {string} root
 */
function neutralRadiusOnDisk(root) {
  return fieldOf(fieldOf(fieldOf(fieldOnDisk(root, "theme.json", "components"), "button"), "neutral"), "radius") ?? null;
}


/**
 * @param {string} root
 */
function cardRadiusOnDisk(root) {
  return fieldOf(fieldOf(fieldOf(fieldOnDisk(root, "theme.json", "components"), "card"), "*"), "radius") ?? null;
}


/** The corner the card sample draws on the Design system canvas, in px. */
function cardSampleCorner() {
  const sample = document.querySelector("[data-dms-design-variant='card:default'] [data-dms-workshop-sample] > *");
  return sample ? Number.parseFloat(getComputedStyle(sample).borderTopLeftRadius) : Number.NaN;
}


/** The corner a card draws at the full radius step, `calc(infinity * 1px)`, which the browser clamps to a very large length. */
const FULL_CORNER_PX = 1e6;
const DISK_POLL_MS = 25;

/**
 * Waits until the card sample on the Design system canvas draws the corner of a radius step: 0 at `none`, and at `full`
 * the last step of a drag across the radius slider, where an earlier step drawn on the way does not count.
 *
 * @param {import("@playwright/test").Page} page
 * @param {"none" | "full"} step
 */
const drawsCorner = (page, step) =>
  page
    .waitForFunction(
      ({ isFull, least }) => {
        const sample = document.querySelector("[data-dms-design-variant='card:default'] [data-dms-workshop-sample] > *");
        if (!sample) return false;
        const corner = Number.parseFloat(getComputedStyle(sample).borderTopLeftRadius);
        return isFull ? corner >= least : corner === 0;
      },
      { isFull: step === "full", least: FULL_CORNER_PX },
      { timeout: MODE_TIMEOUT_MS },
    )
    .then(
      () => true,
      () => false,
    );

/**
 * Waits until `read` answers `expected`, as a file the dev server writes after it answers can lag the answer.
 *
 * @param {() => unknown} read
 * @param {unknown} expected
 */
async function settledOnDisk(read, expected) {
  const deadline = Date.now() + MODE_TIMEOUT_MS;
  while (read() !== expected) {
    if (Date.now() > deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, DISK_POLL_MS));
  }
  return true;
}

/** How the selection of the Design system canvas is drawn: on the selected card's surface and on the selected variant's sample, each its own corner and its outline, in px. */
function selectionOutlines() {
  /** @param {Element | null} element */
  const read = (element) => {
    if (!element) return null;
    const style = getComputedStyle(element);
    return {
      corner: Number.parseFloat(style.borderTopLeftRadius),
      outline: style.outlineStyle,
      width: Number.parseFloat(style.outlineWidth),
      offset: Number.parseFloat(style.outlineOffset),
    };
  };
  const surface = document.querySelector("[data-dms-component-card][data-selected] [data-dms-component-card-body]");
  return {
    surfaceCorner: surface ? Number.parseFloat(getComputedStyle(surface).borderTopLeftRadius) : null,
    card: read(document.querySelector("[data-dms-component-card][data-selected] [data-dms-component-card-frame]")),
    sample: read(document.querySelector("[data-dms-design-variant][aria-current] [data-dms-workshop-sample] > *")),
  };
}


/**
 * @param {string} root
 * @param {number} rem
 * @param {string} cardRadius
 */
function writeCardRadius(root, rem, cardRadius) {
  writeRadius(root, rem);
  const theme = { resolver: "tokens/design.resolver.json", components: { card: { "*": { radius: cardRadius } } } };
  writeFileSync(join(root, "design", "theme.json"), `${JSON.stringify(theme, null, 2)}\n`);
}


/** How many ctrl+wheel steps the traced zoom takes, one per frame. */
const TRACED_ZOOM_STEPS = 6;

/**
 * The elements a few zoom steps of the Design system canvas restyle, read from
 * a Chrome trace: the backend node ids Chrome resolved a style for, and the
 * ids of the canvas's labels, cards' surfaces and board.
 *
 * @param {import("@playwright/test").Page} page
 */
async function zoomRestyles(page) {
  const cdp = await page.context().newCDPSession(page);
  /** @param {string} selector */
  const idsOf = async (selector) => {
    const { root } = await cdp.send("DOM.getDocument", { depth: 0 });
    const { nodeIds } = await cdp.send("DOM.querySelectorAll", { nodeId: root.nodeId, selector });
    return Promise.all(nodeIds.map(async (nodeId) => (await cdp.send("DOM.describeNode", { nodeId })).node.backendNodeId));
  };
  const labels = await idsOf("[data-dms-components-world] [data-dms-canvas-label]");
  const surfaces = await idsOf("[data-dms-components-world] :is([data-dms-component-card-body], [data-dms-design-board])");
  /** @type {unknown[]} */
  const restyled = [];
  cdp.on("Tracing.dataCollected", ({ value }) => {
    for (const event of value) {
      if (fieldOf(event, "name") === "StyleResolver::ResolveStyle") restyled.push(fieldOf(fieldOf(fieldOf(event, "args"), "data"), "nodeId"));
    }
  });
  const complete = new Promise((resolve) => cdp.once("Tracing.tracingComplete", resolve));
  await cdp.send("Tracing.start", { traceConfig: { includedCategories: ["disabled-by-default-devtools.timeline.invalidationTracking"] }, transferMode: "ReportEvents" });
  await page.evaluate(
    (steps) =>
      new Promise((resolve) => {
        const viewport = document.querySelector("[data-dms-components-viewport]");
        if (!viewport) return resolve(undefined);
        const box = viewport.getBoundingClientRect();
        let step = 0;
        const tick = () => {
          if (step === steps) return resolve(undefined);
          viewport.dispatchEvent(new WheelEvent("wheel", { deltaY: -12, ctrlKey: true, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2, bubbles: true, cancelable: true }));
          step += 1;
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    TRACED_ZOOM_STEPS,
  );
  await cdp.send("Tracing.end");
  await complete;
  await cdp.detach();
  const ids = new Set(restyled);
  return { labels: labels.filter((id) => ids.has(id)).length, surfaces: surfaces.length, restyledSurfaces: surfaces.filter((id) => ids.has(id)).length };
}

/** The mockup editor's Design system tab, on its components: tuning an atom, the reach of "Apply to", a drag's writes, and the selection on the canvas. */
export const journeys = [
  {
    id: "components-mode-zoom-restyles-no-surface",
    frontend: "dev",
    backend: "dev",
    title: "a zoom step of the Design system canvas restyles its labels and no card's surface or board, which declare the design's variables and under which Chrome restyles every descendant at each step on some page loads (fails when a zoom step changes a custom property a surface or the board inherits)",
    entryPoint: "/studio/<mockup>?mode=design",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      const name = "components-zoom";
      writeSpec(ctx, name, { title: "Components zoom", pages: [{ id: "home", title: "Home", tree: [{ type: "KpiCard", options: { title: "Revenue" } }] }] });
      try {
        await ctx.verify("the mockup compiles", [ctx.equal("pages", await compiledPages(ctx, name, 1), 1)], { critical: true });
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        await tab.goto(`/studio/${name}?page=home`);
        await openDesignSystem(tab.page);
        await tab.page.waitForTimeout(1500);
        const zoom = await zoomRestyles(tab.page);
        await ctx.verify("the traced zoom restyles the labels it keeps at their screen size, and none of the surfaces and boards that declare the design's variables", [
          ctx.holds("labels restyled", zoom.labels > 0, JSON.stringify(zoom)),
          ctx.holds("surfaces found", zoom.surfaces > 1, JSON.stringify(zoom)),
          ctx.equal("surfaces restyled", zoom.restyledSurfaces, 0),
        ]);
      } finally {
        rmSync(join(root, "mockups", name), { recursive: true, force: true });
      }
    },
  },
  {
    id: "components-mode-tunes-a-role-with-reach-and-undo",
    frontend: "dev",
    backend: "dev",
    title: "the mockup editor's Design system tab previews what \"Apply to\" reaches on the canvas, writes the corner of a role's buttons to design/theme.json, and undo takes it back",
    entryPoint: "/studio/<mockup>, Design system tab",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      const name = "components-mode";
      writeSpec(ctx, name, { title: "Design system tab", pages: [{ id: "home", title: "Home", tree: [{ type: "KpiCard", options: { title: "Revenue" } }] }] });
      try {
        await ctx.verify("the mockup compiles", [ctx.equal("pages", await compiledPages(ctx, name, 1), 1)], { critical: true });
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        await tab.goto(`/studio/${name}?page=home`);
        await openDesignSystem(tab.page);
        const lanes = await tab.page.evaluate(() => [...document.querySelectorAll("[data-dms-components-lane]")].map((lane) => lane.getAttribute("data-dms-components-lane")));
        const isBoardFirst = await tab.page.evaluate(() => document.querySelector("[data-dms-components-world]")?.firstElementChild?.hasAttribute("data-dms-design-frame") === true);
        await ctx.verify(
          "the Design system tab draws the board first, then its lanes",
          [ctx.holds("the board's column opens the world", isBoardFirst, "first child of the world"), ctx.equal("lanes", lanes.join(), "atom,molecule,organism,project")],
          { critical: true },
        );

        await selectOnCanvas(tab.page, "[data-dms-workshop-sample='button:neutral-outline:rest']");
        await tab.page.locator("[data-dms-tuner-rung=role]").hover();
        await tab.page.waitForSelector("[data-dms-canvas-mark=reach]", { timeout: MODE_TIMEOUT_MS });
        const marks = await reachMarks(tab.page);
        await ctx.verify("hovering the role choice tints the neutral rows of the Buttons card: one band for outline and ghost, which follow each other, and one for link, past a primary row", [
          ctx.equal("bands in the Buttons card", marks.buttons?.band ?? 0, 2),
        ]);

        await tab.page.locator("[data-dms-tuner-rung=role]").click();
        await tab.page.locator("[data-dms-tuner-radius] [role=slider]").first().press("End", { timeout: MODE_TIMEOUT_MS });
        const written = await tab.page
          .waitForFunction(() => document.querySelector("[data-dms-tuner-radius] [data-dms-tuner-changed]") !== null, undefined, { timeout: MODE_TIMEOUT_MS })
          .then(
            () => true,
            () => false,
          );
        await ctx.verify("the corner of every neutral button is written to design/theme.json", [ctx.holds("the radius control is marked as set", written, "changed mark"), ctx.equal("components.button.neutral.radius", neutralRadiusOnDisk(root), "full")]);

        await tab.page.locator("[data-dms-canvas-undo]:visible").click();
        const undone = await tab.page
          .waitForFunction(() => document.querySelector("[data-dms-tuner-radius] [data-dms-tuner-changed]") === null, undefined, { timeout: MODE_TIMEOUT_MS })
          .then(
            () => true,
            () => false,
          );
        await ctx.verify("undo takes the corner back", [ctx.holds("the radius control is no longer set", undone, "changed mark"), ctx.equal("components.button.neutral.radius", neutralRadiusOnDisk(root), null)]);
      } finally {
        rmSync(join(root, "design"), { recursive: true, force: true });
        rmSync(join(root, "mockups", name), { recursive: true, force: true });
      }
    },
  },
  {
    id: "components-mode-draws-a-drag-and-writes-it-once",
    frontend: "dev",
    backend: "dev",
    title: "in the mockup editor's Design system tab, a drag of the card's corner redraws the card on the canvas while it lasts and writes design/theme.json once, on release",
    entryPoint: "/studio/<mockup>, Design system tab, the card variant selected",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      const name = "components-drag";
      writeSpec(ctx, name, { title: "Components drag", pages: [{ id: "home", title: "Home", tree: [{ type: "KpiCard", options: { title: "Revenue" } }] }] });
      try {
        await ctx.verify("the mockup compiles", [ctx.equal("pages", await compiledPages(ctx, name, 1), 1)], { critical: true });
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        await tab.goto(`/studio/${name}?page=home`);
        await openDesignSystem(tab.page);
        await selectOnCanvas(tab.page, "[data-dms-design-variant='card:default']");
        const controls = await tab.page.evaluate(() => ["spacing", "text", "radius"].filter((key) => document.querySelector(`[data-dms-tuner-${key}]`) !== null));
        await ctx.verify("the card's shape offers its corner alone, the one setting a card takes", [ctx.equal("controls", controls.join(), "radius")]);

        /** @type {string[]} */
        const writes = [];
        tab.page.on("request", (request) => {
          const url = new URL(request.url());
          if (request.method() === "PATCH" && url.pathname === "/api/mockup-design") writes.push(url.search);
        });
        const before = await tab.page.evaluate(cardSampleCorner);
        const box = await tab.page.locator("[data-dms-tuner-radius]").boundingBox();
        if (!box) throw new Error("no radius control");
        const y = box.y + box.height / 2;
        await tab.page.mouse.move(box.x + 4, y);
        await tab.page.mouse.down();
        for (let step = 1; step <= 20; step += 1) await tab.page.mouse.move(box.x + 4 + ((box.width - 6) * step) / 20, y);
        const drawn = await drawsCorner(tab.page, "full");
        const during = await tab.page.evaluate(cardSampleCorner);
        await ctx.verify("the canvas draws the card's corner while the drag lasts, before anything is written (a canvas that waits for design/ fails it)", [
          ctx.holds("the card sample takes the dragged corner", drawn, `${before}px → ${during}px`),
          ctx.equal("writes during the drag", writes.length, 0),
        ]);

        const patched = tab.page.waitForResponse((response) => response.request().method() === "PATCH" && new URL(response.url()).pathname === "/api/mockup-design", { timeout: MODE_TIMEOUT_MS });
        await tab.page.mouse.up();
        const answered = (await patched).ok();
        const onDisk = await settledOnDisk(() => cardRadiusOnDisk(root), "full");
        const written = await tab.page
          .waitForFunction(() => document.querySelector("[data-dms-tuner-radius] [data-dms-tuner-changed]") !== null, undefined, { timeout: MODE_TIMEOUT_MS })
          .then(
            () => true,
            () => false,
          );
        const kept = await drawsCorner(tab.page, "full");
        const after = await tab.page.evaluate(cardSampleCorner);
        await ctx.verify("the release writes the corner it ends on, once, and the canvas keeps it", [
          ctx.holds("the write is answered", answered, "PATCH /api/mockup-design"),
          ctx.holds("design/ holds the corner it ends on", onDisk, String(cardRadiusOnDisk(root))),
          ctx.holds("the radius control is marked as set", written, "changed mark"),
          ctx.holds("the card sample keeps the full corner", kept, `${after}px`),
          ctx.equal("writes of the drag", writes.length, 1),
          ctx.equal("the card sample's corner after the write", after, during),
        ]);
      } finally {
        rmSync(join(root, "design"), { recursive: true, force: true });
        rmSync(join(root, "mockups", name), { recursive: true, force: true });
      }
    },
  },
  {
    id: "components-mode-selection-follows-the-corner",
    frontend: "dev",
    backend: "dev",
    title: "the Design system canvas draws its selection around the selected card and variant at a fixed distance from their own corner, square at radius 0 and round at a large one",
    entryPoint: "/studio/<mockup>, Design system tab, the card variant selected",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      const name = "components-selection";
      writeSpec(ctx, name, { title: "Components selection", pages: [{ id: "home", title: "Home", tree: [{ type: "KpiCard", options: { title: "Revenue" } }] }] });
      try {
        await ctx.verify("the mockup compiles", [ctx.equal("pages", await compiledPages(ctx, name, 1), 1)], { critical: true });
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        for (const [rem, cardRadius] of /** @type {const} */ ([
          [0, "none"],
          [1.5, "full"],
        ])) {
          writeCardRadius(root, rem, cardRadius);
          await tab.goto(`/studio/${name}?page=home`);
          await openDesignSystem(tab.page);
          await selectOnCanvas(tab.page, "[data-dms-design-variant='card:default']");
          await tab.page.waitForSelector("[data-dms-design-variant='card:default'][aria-current]", { timeout: MODE_TIMEOUT_MS });
          const isAtCorner = await drawsCorner(tab.page, cardRadius);
          const drawn = await tab.page.evaluate(selectionOutlines);
          const outlined = (/** @type {ReturnType<typeof selectionOutlines>["card"]} */ part) => part !== null && part.outline === "solid" && part.width > 0 && part.offset > 0;
          await ctx.verify(`at a project radius of ${rem}rem and a card corner of ${cardRadius}, the selection is the outline of the selected element, which follows its corner outside it (a ring of a fixed corner fails it)`, [
            ctx.holds("the selected card's surface", outlined(drawn.card), JSON.stringify(drawn.card)),
            ctx.equal("the card's outline follows its surface's corner", drawn.card?.corner, drawn.surfaceCorner),
            ctx.holds("the selected variant's sample", outlined(drawn.sample), JSON.stringify(drawn.sample)),
            ctx.holds(`the selected variant's sample draws the ${cardRadius} corner`, isAtCorner, JSON.stringify(drawn.sample)),
          ]);
        }
      } finally {
        rmSync(join(root, "design"), { recursive: true, force: true });
        rmSync(join(root, "mockups", name), { recursive: true, force: true });
      }
    },
  },
];
