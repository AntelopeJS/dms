import { compiledPages, writeSpec } from "./mockups/spec.mjs";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 */

const POLL_MS = 500;
/** The mockup whose Overview the twelve-page journey opens. */
const SHOP_MOCKUP = "overview-shop";
/** Pages of the shop mockup: more than the Overview draws live. */
const SHOP_PAGES = 12;
/** Blocks of each shop page: three KPIs and a table. */
const SHOP_BLOCKS = 4;
/** How many frames the Overview draws live at once, `LIVE_FRAMES` of `useMockupOverview`. */
const LIVE_FRAMES = 5;
/** How long the Overview has to draw every page of the shop mockup live once and capture it. */
const SHOP_DRAW_TIMEOUT_MS = 90_000;
/** The mockup whose Overview images the faithful-capture journey compares to their live frames. */
const FAITHFUL_MOCKUP = "overview-faithful";
/** How long the Overview has to draw both pages of the faithful mockup live and capture them. */
const FAITHFUL_DRAW_TIMEOUT_MS = 90_000;
/** The width, in pixels, an image and its live frame are both drawn at to be compared. */
const COMPARE_WIDTH_PX = 320;
/** How far a channel, of 255, may be from the live frame's before the pixel counts as different. */
const PIXEL_TOLERANCE = 48;
/** The share of pixels that may differ: the two scales of one page differ by about 0.5% in anti-aliasing, and an image without the sketch or the chart by 17% or more. */
const DIFFERING_LIMIT = 0.03;
/** The widest the browser is: the Overview draws both pages live, side by side, at a size to read. */
const COMPARE_VIEWPORT = { width: 1600, height: 1000 };

/** A page of blocks that holds a KPI, a chart on a fixture and a sketch, which the preview draws in an iframe. */
const FAITHFUL_HOME = {
  id: "home",
  title: "Home",
  fixtures: {
    revenue: {
      value: 48210,
      series: [{ name: "Revenue", data: Array.from({ length: 14 }, (_, day) => ({ x: `2026-11-${String(day + 15).padStart(2, "0")}`, y: 100 + ((day * 37) % 60) + day * 4 })) }],
    },
  },
  tree: [
    { id: "kpi", type: "KpiCard", options: { title: "Revenue", staticValue: 48210 } },
    { id: "sales", type: "ChartCard", options: { title: "Revenue", fetchUrl: "fixture:revenue" }, children: [{ id: "chart", type: "ChartArea", options: { xaxisType: "datetime" } }] },
    {
      id: "promo",
      type: "sketch",
      options: {
        html: '<section class="promo"><h2>Black Friday</h2><p>Up to 40% off the whole catalogue.</p><ul><li>Free delivery</li><li>Gift wrap</li></ul><a class="cta">Shop the sale</a></section>',
        css: ".promo{background:linear-gradient(135deg,#6d28d9,#db2777);color:#fff;border-radius:12px;padding:24px}.promo h2{color:#fff;font-size:28px}.promo ul{display:flex;gap:16px;padding:0;list-style:none}.promo li{background:rgba(255,255,255,.18);border-radius:999px;padding:4px 12px}.cta{display:inline-block;margin-top:12px;background:#fff;color:#6d28d9;border-radius:8px;padding:8px 16px;font-weight:700}",
        height: 260,
        caption: "Promo banner",
      },
    },
  ],
};

/** A custom page: one sketch the preview draws in an iframe, around the dashboard's own sidebar. */
const FAITHFUL_LANDING = {
  id: "landing",
  title: "Landing",
  custom: true,
  html: '<main class="hero"><h1>Welcome to the shop</h1><p>Everything you need, delivered.</p><div class="grid"><div>One</div><div>Two</div><div>Three</div></div></main>',
  css: ".hero{background:#0f172a;color:#e2e8f0;padding:48px;border-radius:12px}.hero h1{color:#38bdf8;font-size:40px}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}.grid div{background:#1e293b;border-radius:8px;padding:32px;text-align:center}",
  height: 500,
};

/** A live frame that drew its page and shows it: the Overview also draws the other theme's page in hidden frames (`data-background`), which show nothing. */
const SHOWN_LIVE_FRAME = "[data-dms-mockup-overview-preview][data-drawn]:not([data-background])";

/**
 * Whether every frame of the Overview shows a current image, and `count` live frames drew their page and show it.
 *
 * @param {import("playwright-core").Page} page
 * @param {number} count
 */
function imagesAndLiveFramesReady(page, count) {
  return page.evaluate(({ expected, selector }) => {
    const images = [...document.querySelectorAll("[data-dms-mockup-overview-capture]")];
    const isCurrent = (image) => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0 && !image.hasAttribute("data-stale");
    return images.length === expected && images.every(isCurrent) && document.querySelectorAll(selector).length === expected;
  }, { expected: count, selector: SHOWN_LIVE_FRAME });
}

/**
 * The image the Overview shows for the page `id`, as the browser holds it.
 *
 * @param {import("playwright-core").Page} page
 * @param {string} id
 */
function capturedImage(page, id) {
  return page.evaluate(async (pageId) => {
    const image = document.querySelector(`[data-dms-mockup-overview-frame="${pageId}"] [data-dms-mockup-overview-capture]`);
    if (!(image instanceof HTMLImageElement)) return undefined;
    const blob = await (await fetch(image.src)).blob();
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return { type: blob.type, base64: btoa(binary) };
  }, id);
}

/**
 * How much of the image differs from the live frame: both drawn `COMPARE_WIDTH_PX` wide, the share of pixels with a channel more than `PIXEL_TOLERANCE` apart, and the mean of the largest channel difference.
 *
 * @param {import("playwright-core").Page} page
 * @param {{ type: string, base64: string }} capture
 * @param {string} live The live frame's screenshot, PNG, in base64
 */
function imageDifference(page, capture, live) {
  return page.evaluate(
    async (/** @type {{ images: string[], width: number, tolerance: number }} */ { images, width, tolerance }) => {
      const load = async (/** @type {string} */ url) => {
        const image = new Image();
        image.src = url;
        await image.decode();
        return image;
      };
      const [shown, drawn] = await Promise.all(images.map(load));
      const height = Math.round((width * shown.naturalHeight) / shown.naturalWidth);
      const pixels = (/** @type {HTMLImageElement} */ image) => {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("a canvas cannot be drawn on");
        context.imageSmoothingQuality = "high";
        context.drawImage(image, 0, 0, width, height);
        return context.getImageData(0, 0, width, height).data;
      };
      const [a, b] = [pixels(shown), pixels(drawn)];
      let differing = 0;
      let total = 0;
      for (let at = 0; at < a.length; at += 4) {
        const gap = Math.max(Math.abs(a[at] - b[at]), Math.abs(a[at + 1] - b[at + 1]), Math.abs(a[at + 2] - b[at + 2]));
        total += gap;
        if (gap > tolerance) differing += 1;
      }
      const count = a.length / 4;
      return { share: differing / count, mean: total / count, capture: [shown.naturalWidth, shown.naturalHeight], live: [drawn.naturalWidth, drawn.naturalHeight] };
    },
    { images: [`data:${capture.type};base64,${capture.base64}`, `data:image/png;base64,${live}`], width: COMPARE_WIDTH_PX, tolerance: PIXEL_TOLERANCE },
  );
}


/**
 * One page of the shop mockup: three KPIs over a table of 40 generated rows.
 *
 * @param {number} index
 * @param {string} category
 */
function shopPage(index, category) {
  return {
    id: `page-${index}`,
    title: `Page ${index}`,
    category,
    fixtures: {
      orders: {
        $generate: {
          rows: 40,
          fields: { _id: "id", name: "name", email: "email", since: "date", orders: { number: [0, 60] }, spent: { money: [50, 9000] }, tier: ["free", "pro", "enterprise"] },
        },
      },
    },
    tree: [
      { type: "KpiCard", options: { title: "Revenue", staticValue: 48210 } },
      { type: "KpiCard", options: { title: "Orders", staticValue: 1204 } },
      { type: "KpiCard", options: { title: "Customers", staticValue: 311 } },
      {
        type: "TableView",
        options: {
          caption: "Orders",
          fetchUrl: "fixture:orders",
          columns: { name: { type: "string" }, email: { type: "string" }, since: { type: "date" }, orders: { type: "number" }, spent: { type: "number" }, tier: { type: "string" } },
        },
      },
    ],
  };
}

/**
 * How many iframes the Overview has live, how many of its frames show a
 * page (a decoded capture image, or a live frame that drew its page), and
 * how many live frames drew their page, hidden ones that draw the other theme included, show all `blocks` of it with data.
 *
 * @param {import("playwright-core").Page} page
 * @param {number} blocks
 */
function overviewState(page, blocks) {
  return page.evaluate(({ count, shownLive }) => {
    const frames = [...document.querySelectorAll("[data-dms-mockup-overview-frame]")];
    const shown = frames.filter((frame) => {
      const image = frame.querySelector("[data-dms-mockup-overview-capture]");
      if (image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0) return true;
      const id = frame.getAttribute("data-dms-mockup-overview-frame");
      return document.querySelector(`[data-dms-mockup-overview-slot="${id}"] ${shownLive}`) !== null;
    });
    const drawn = [...document.querySelectorAll("[data-dms-mockup-overview-preview][data-drawn]")];
    const withData = drawn.filter((frame) => {
      const states = [...(frame instanceof HTMLIFrameElement ? (frame.contentDocument?.querySelectorAll("[data-dms-block-state]") ?? []) : [])].map((block) =>
        block.getAttribute("data-dms-block-state"),
      );
      return states.length === count && states.every((state) => state === "ok");
    });
    return { frames: frames.length, shown: shown.length, live: document.querySelectorAll("[data-dms-mockup-overview-preview]").length, drawn: drawn.length, withData: withData.length };
  }, { count: blocks, shownLive: SHOWN_LIVE_FRAME });
}

/** The mockup whose page 2 is drawn again, taller or shorter, after its stored capture went stale. */
const TAKEOVER_MOCKUP = "overview-takeover";
/** How many times the takeover is measured: each run changes the page, so its stored capture is stale again. */
const TAKEOVER_RUNS = 5;
/** How long the frame is sampled after a hard load, in milliseconds: the live frame takes over from the capture in the first seconds. */
const TAKEOVER_SAMPLE_MS = 25_000;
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
  const orders = { $generate: { rows: 40, fields: { _id: "id", name: "name", since: "date", spent: { money: [50, 9000] } } } };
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
 * Installs a sampler that follows, on each animation frame, the height of the frame of `page` and writes the heights it took, in order and with no repeat, to `data-frame-heights` of the document, and `data-frame-started` as `stale` when the first image the frame showed was a stale capture, from which the heights are followed.
 *
 * @param {{ page: string, duration: number }} options
 */
function installFrameSampler({ page, duration }) {
  const heights = [];
  const started = performance.now();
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
    }
    if (now - started < duration) requestAnimationFrame(sample);
  };
  requestAnimationFrame(sample);
}

/** The Overview of a mockup with more pages than it draws live. */
export const journeys = [
  {
    id: "mockup-overview-of-twelve-pages-stays-responsive",
    title: `the Overview of a ${SHOP_PAGES}-page mockup, in a browser without Web Locks as on a plain HTTP host, draws at most ${LIVE_FRAMES} pages live and shows every page, as a capture or a live frame, within ${SHOP_DRAW_TIMEOUT_MS / 1000} s`,
    entryPoint: `/mockup?name=${SHOP_MOCKUP}`,
    backend: "dev",
    async run(/** @type {Ctx} */ ctx) {
      const categories = ["sales", "catalog", "customers"].map((id) => ({ id, title: id }));
      writeSpec(ctx, SHOP_MOCKUP, {
        title: "Shop",
        categories,
        pages: Array.from({ length: SHOP_PAGES }, (_, index) => shopPage(index + 1, categories[index % categories.length].id)),
      });
      const compiled = await compiledPages(ctx, SHOP_MOCKUP, SHOP_PAGES);
      await ctx.verify("the mockup compiled", [ctx.equal("its pages", compiled, SHOP_PAGES)], { critical: true });
      const admin = await ctx.tab("admin");
      await admin.signIn("admin");
      const { page: viewer } = admin;
      await viewer.context().addInitScript(() => {
        Object.defineProperty(Navigator.prototype, "locks", { get: () => undefined });
      });
      await admin.goto(`/mockup?name=${SHOP_MOCKUP}`);
      const deadline = Date.now() + SHOP_DRAW_TIMEOUT_MS;
      let state = await overviewState(viewer, SHOP_BLOCKS);
      let most = state.live;
      while (Date.now() < deadline && (state.shown < SHOP_PAGES || state.drawn === 0 || state.withData < state.drawn)) {
        await viewer.waitForTimeout(POLL_MS);
        state = await overviewState(viewer, SHOP_BLOCKS);
        most = Math.max(most, state.live);
      }
      await viewer.waitForTimeout(POLL_MS);
      const settled = await overviewState(viewer, SHOP_BLOCKS);
      most = Math.max(most, settled.live);
      await ctx.verify("the Overview shows every page, drawn live or as a capture, with no more live frames than its cap", [
        ctx.holds(`no more than ${LIVE_FRAMES} frames are ever live`, most <= LIVE_FRAMES, `${most} live at most`),
        ctx.equal(`all ${SHOP_PAGES} frames show a capture or a drawn live frame within ${SHOP_DRAW_TIMEOUT_MS / 1000} s`, { frames: settled.frames, shown: settled.shown }, { frames: SHOP_PAGES, shown: SHOP_PAGES }),
        ctx.holds(`every live frame that drew its page shows its ${SHOP_BLOCKS} blocks with data`, settled.drawn > 0 && settled.withData === settled.drawn, `${settled.withData} of ${settled.drawn} drawn live frames have data`),
      ]);
    },
  },
  {
    id: "mockup-overview-image-is-its-live-frame",
    title: `the Overview's image of a page holding a sketch and a chart, and of a custom page, is the page its live frame draws: under ${DIFFERING_LIMIT * 100}% of its pixels differ`,
    entryPoint: `/mockup?name=${FAITHFUL_MOCKUP}`,
    backend: "dev",
    async run(/** @type {Ctx} */ ctx) {
      writeSpec(ctx, FAITHFUL_MOCKUP, { title: "Faithful", pages: [FAITHFUL_HOME, FAITHFUL_LANDING] });
      const compiled = await compiledPages(ctx, FAITHFUL_MOCKUP, 2);
      await ctx.verify("the mockup compiled", [ctx.equal("its pages", compiled, 2)], { critical: true });
      const admin = await ctx.tab("admin");
      await admin.signIn("admin");
      const { page: viewer } = admin;
      await viewer.setViewportSize(COMPARE_VIEWPORT);
      await admin.goto(`/mockup?name=${FAITHFUL_MOCKUP}`);
      const deadline = Date.now() + FAITHFUL_DRAW_TIMEOUT_MS;
      while (Date.now() < deadline && !(await imagesAndLiveFramesReady(viewer, 2))) await viewer.waitForTimeout(POLL_MS);
      const checks = [];
      for (const id of ["home", "landing"]) {
        const capture = await capturedImage(viewer, id);
        const live = await viewer.locator(`[data-dms-mockup-overview-slot="${id}"] [data-dms-mockup-overview-preview]`).screenshot();
        const difference = capture ? await imageDifference(viewer, capture, live.toString("base64")) : undefined;
        const detail = difference ? `${(difference.share * 100).toFixed(2)}% of the pixels differ, the largest channel gap is ${difference.mean.toFixed(1)} of 255 on average, the image is ${difference.capture.join("×")} and the live frame ${difference.live.join("×")}` : "the page has no image";
        checks.push(ctx.holds(`the image of ${id} differs from its live frame in under ${DIFFERING_LIMIT * 100}% of its pixels`, difference !== undefined && difference.share < DIFFERING_LIMIT, detail));
      }
      await ctx.verify("the Overview's images are the pages their live frames draw", checks);
    },
  },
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
      await viewer.setViewportSize(COMPARE_VIEWPORT);
      await admin.goto(`/mockup?name=${TAKEOVER_MOCKUP}`);
      const deadline = Date.now() + SHOP_DRAW_TIMEOUT_MS;
      while (Date.now() < deadline && !(await imagesAndLiveFramesReady(viewer, 3))) await viewer.waitForTimeout(POLL_MS);
      await viewer.waitForTimeout(5_000);
      await viewer.context().addInitScript(installFrameSampler, { page: TAKEOVER_PAGE, duration: TAKEOVER_SAMPLE_MS });
      const throttling = await viewer.context().newCDPSession(viewer);
      await throttling.send("Emulation.setCPUThrottlingRate", { rate: TAKEOVER_CPU_SLOWDOWN });
      const runs = [];
      for (let run = 1; run <= TAKEOVER_RUNS; run += 1) {
        await viewer.goto("about:blank");
        writeSpec(ctx, TAKEOVER_MOCKUP, takeoverSpec(run % 2 === 1 ? 5 : 0));
        await compiledPages(ctx, TAKEOVER_MOCKUP, 3);
        await viewer.waitForTimeout(POLL_MS * 4);
        await admin.goto(`/mockup?name=${TAKEOVER_MOCKUP}`);
        await viewer.waitForTimeout(TAKEOVER_SAMPLE_MS + 500);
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
