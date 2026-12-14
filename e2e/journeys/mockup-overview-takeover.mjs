import { compiledPages, writeSpec } from "./mockups/spec.mjs";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 */

const POLL_MS = 500;
/** How long the Overview has to draw every page of the mockup live once and capture it. */
const DRAW_TIMEOUT_MS = 90_000;
/** The browser's size: wide enough for the Overview to draw the three pages side by side. */
const VIEWPORT = { width: 1600, height: 1000 };

/**
 * Whether every frame of the Overview shows a current image, on `count` frames.
 *
 * @param {import("playwright-core").Page} page
 * @param {number} count
 */
function imagesReady(page, count) {
  return page.evaluate((expected) => {
    const images = [...document.querySelectorAll("[data-dms-mockup-overview-capture]")];
    return images.length === expected && images.every((image) => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0 && !image.hasAttribute("data-stale"));
  }, count);
}

/** The mockup whose page 2 is drawn again, taller or shorter, after its stored capture went stale. */
const TAKEOVER_MOCKUP = "overview-takeover";
/** How many times the takeover is measured: each run changes the page, so its stored capture is stale again, the first growing the frame and the second shrinking it. */
const TAKEOVER_RUNS = 2;
/** How long the frame is sampled after a hard load at most, in milliseconds: the live frame takes over from the capture in the first seconds. */
const TAKEOVER_SAMPLE_MS = 25_000;
/** How long the frame is still sampled once its live frame said its page is drawn, in milliseconds: the page's own height reaches the frame in it. */
const TAKEOVER_HOLD_MS = 3_000;
/** How many times slower than this machine the browser runs during the takeover: a loaded host lays the page out in steps more than a hold apart, which a fast one hides. */
const TAKEOVER_CPU_SLOWDOWN = 6;
/** The page whose stale capture the live frame takes over from. */
const TAKEOVER_PAGE = "page-2";

/**
 * The spec of the takeover mockup: three pages, the second with `extra` KPIs more than its capture was taken with.
 *
 * @param {number} extra
 */
function takeoverSpec(extra) {
  const orders = { $generate: { rows: 40, fields: { _id: "id", name: "name", since: "date", spent: { money: [5000, 900000] } } } };
  const kpi = (/** @type {string} */ title, /** @type {number} */ value) => ({ type: "KpiCard", options: { title, staticValue: value } });
  const table = { type: "TableView", options: { caption: "Orders", fetchUrl: "fixture:orders", columns: { name: { type: "string" }, since: { type: "date" }, spent: { type: "number" } } } };
  const page = (/** @type {string} */ id, /** @type {unknown[]} */ tree) => ({ id, title: id, fixtures: { orders }, tree });
  return {
    title: "Takeover",
    pages: [
      page("page-1", [kpi("Revenue", 48210), table]),
      page(TAKEOVER_PAGE, [...Array.from({ length: 6 + extra }, (_, index) => kpi(`Metric ${index + 1}`, (index + 1) * 100)), table]),
      page("page-3", [kpi("Customers", 311), table]),
    ],
  };
}

/**
 * Installs a sampler that follows, on each animation frame, the height of the frame of `page` and writes the heights it took, in order and with no repeat, to `data-frame-heights` of the document, and `data-frame-started` as `stale` when the first image the frame showed was a stale capture, from which the heights are followed. It stops `hold` milliseconds after the live frame of `page` says the page is drawn, the last moment a height it took while it laid out could reach the frame, or `duration` milliseconds after the load, and then sets `data-frame-sampled`.
 *
 * @param {{ page: string, duration: number, hold: number }} options
 */
function installFrameSampler({ page, duration, hold }) {
  const heights = [];
  const started = performance.now();
  let drawnAt = Number.POSITIVE_INFINITY;
  const sample = (/** @type {number} */ now) => {
    const frame = document.querySelector(`[data-dms-mockup-overview-frame="${page}"]`);
    if (frame instanceof HTMLElement && frame.querySelector("[data-dms-mockup-overview-capture]")) {
      const height = Number.parseFloat(frame.style.height);
      if (heights.length === 0) {
        document.documentElement.dataset.frameStarted = frame.querySelector("[data-dms-mockup-overview-capture][data-stale]") ? "stale" : "current";
      }
      if (heights.at(-1) !== height) {
        heights.push(height);
        document.documentElement.dataset.frameHeights = heights.join(",");
      }
      if (document.querySelector(`[data-dms-mockup-overview-preview][data-drawn="${page}"]:not([data-background])`)) drawnAt = Math.min(drawnAt, now);
    }
    if (now - started < duration && now - drawnAt < hold) requestAnimationFrame(sample);
    else document.documentElement.dataset.frameSampled = "";
  };
  requestAnimationFrame(sample);
}

/** The Overview's live frame as it takes over from the capture it shows. */
export const journeys = [
  {
    id: "mockup-overview-takeover-never-resizes-the-frame-twice",
    title: `a live frame that takes over from a stale capture keeps the capture's height until its page is drawn, then takes the page's own: ${TAKEOVER_RUNS} hard loads each change the frame height once`,
    entryPoint: `/mockup?name=${TAKEOVER_MOCKUP}`,
    backend: "dev",
    async run(/** @type {Ctx} */ ctx) {
      writeSpec(ctx, TAKEOVER_MOCKUP, takeoverSpec(0));
      const compiled = await compiledPages(ctx, TAKEOVER_MOCKUP, 3);
      await ctx.verify("the mockup compiled", [ctx.equal("its pages", compiled, 3)], { critical: true });
      const admin = await ctx.tab("admin");
      await admin.signIn("admin");
      const { page: viewer } = admin;
      await viewer.setViewportSize(VIEWPORT);
      await admin.goto(`/mockup?name=${TAKEOVER_MOCKUP}`);
      const deadline = Date.now() + DRAW_TIMEOUT_MS;
      while (Date.now() < deadline && !(await imagesReady(viewer, 3))) await viewer.waitForTimeout(POLL_MS);
      await viewer.waitForTimeout(5_000);
      await viewer.context().addInitScript(installFrameSampler, { page: TAKEOVER_PAGE, duration: TAKEOVER_SAMPLE_MS, hold: TAKEOVER_HOLD_MS });
      const throttling = await viewer.context().newCDPSession(viewer);
      await throttling.send("Emulation.setCPUThrottlingRate", { rate: TAKEOVER_CPU_SLOWDOWN });
      const runs = [];
      for (let run = 1; run <= TAKEOVER_RUNS; run += 1) {
        await viewer.goto("about:blank");
        writeSpec(ctx, TAKEOVER_MOCKUP, takeoverSpec(run % 2 === 1 ? 5 : 0));
        await compiledPages(ctx, TAKEOVER_MOCKUP, 3);
        await viewer.waitForTimeout(POLL_MS * 4);
        await admin.goto(`/mockup?name=${TAKEOVER_MOCKUP}`);
        await viewer.locator("html[data-frame-sampled]").waitFor({ state: "attached", timeout: TAKEOVER_SAMPLE_MS + 5_000 });
        const distinct = ((await viewer.locator("html").getAttribute("data-frame-heights")) ?? "").split(",").filter(Boolean);
        const started = (await viewer.locator("html").getAttribute("data-frame-started")) === "stale";
        runs.push({ run, started, distinct });
      }
      await ctx.verify("the live frame never takes a height the page only had while it laid out", runs.flatMap(({ run, started, distinct }) => [
        ctx.holds(`run ${run} starts from a stale capture`, started, `the first sample of the frame ${started ? "shows" : "does not show"} one`),
        ctx.holds(`run ${run} changes the frame height once, from the capture's to the page's`, distinct.length === 2, `heights in order: ${distinct.join(" → ")}`),
      ]));
    },
  },
];
