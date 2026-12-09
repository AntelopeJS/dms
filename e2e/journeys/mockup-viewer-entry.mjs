import { compiledPages, writeSpec } from "./mockups/spec.mjs";
import { previewStates, SETTLE_MS } from "./mockups/preview.mjs";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 */

const MOCKUP = "viewer-entry";
/** Live routes of the playground a KPI and a chart of the mockup read. */
const LIVE = { kpi: "/api/dashboard/kpi/revenue", chart: "/api/dashboard/sales" };
const ROWS_FIXTURE = "users";
const ROWS = [{ _id: "s1", name: "Sample row" }];
/** The data blocks of the mockup's page: a KPI, a chart and a table. */
const BLOCKS = 3;
/**
 * The request budget of a cold-cache entry of the viewer: the page, its preview frame, their code and their data, 118
 * on a production build once the viewer's own code is one chunk. A file the page and its frame both fetch counts once:
 * the frame fetches a chunk again while the page's fetch of it is still in flight, which happens or not with how many
 * connections the browser has free. One of them is the chunk of the canvas modules the viewer and the flow canvas of its
 * database diagram both load (the dot grid, the canvas keys), which the bundler keeps apart from the viewer's own chunk.
 */
const COLD_ENTRY_MAX_REQUESTS = 126;
/** How many cold entries, each in a new browser context, and warm entries after the last one, the viewer journey times. */
const COLD_ENTRIES = 3;
const WARM_ENTRIES = 5;
/**
 * What one entry of the viewer sent until its preview frame drew: each request the network answered, of the page and
 * its frames, and how long the frame took to draw.
 *
 * @typedef {{ requests: { entry: string, kind: string, inPreview: boolean }[], states: string[], drawnMs: number }} ViewerEntry
 */

/**
 * Opens the viewer at `url` in a new page of `context`, and records its requests until the preview frame drew.
 *
 * @param {import("playwright-core").BrowserContext} context
 * @param {string} url
 * @returns {Promise<ViewerEntry>}
 */
async function viewerEntry(context, url) {
  const page = await context.newPage();
  const network = await context.newCDPSession(page);
  await network.send("Network.enable");
  /** @type {Map<string, ViewerEntry["requests"][number] & { frameId: string | undefined }>} */
  const sent = new Map();
  /** @type {Set<string>} */
  const fromCache = new Set();
  /** @type {Set<string>} */
  const finished = new Set();
  network.on("Network.requestWillBeSent", ({ requestId, request, type, frameId }) => {
    if (request.url.startsWith("data:")) return;
    sent.set(requestId, { entry: `${request.method} ${new URL(request.url).pathname}`, kind: type ?? "Other", inPreview: false, frameId });
  });
  network.on("Network.requestServedFromCache", ({ requestId }) => fromCache.add(requestId));
  network.on("Network.responseReceived", ({ requestId, response }) => {
    if (response.fromDiskCache || response.fromPrefetchCache) fromCache.add(requestId);
  });
  network.on("Network.loadingFinished", ({ requestId }) => finished.add(requestId));
  const startedAt = Date.now();
  await page.goto(url);
  const states = await previewStates(page, BLOCKS);
  const drawnMs = Date.now() - startedAt - SETTLE_MS;
  const mainFrame = [...sent.values()].find(({ kind }) => kind === "Document")?.frameId;
  await page.close();
  const requests = [...sent]
    .filter(([requestId]) => finished.has(requestId) && !fromCache.has(requestId))
    .map(([, { entry, kind, frameId }]) => ({ entry, kind, inPreview: frameId !== mainFrame }));
  return { requests, states, drawnMs };
}

/** How fast the `/mockup` viewer loads, seen from a run's browser. */
export const journeys = [
  {
    id: "mockup-viewer-cold-entry-requests",
    title: `a cold-cache entry of the /mockup viewer, its preview frame included, sends fewer than ${COLD_ENTRY_MAX_REQUESTS} requests`,
    entryPoint: `/mockup?name=${MOCKUP}`,
    backend: "dev",
    async run(/** @type {Ctx} */ ctx) {
      writeSpec(ctx, MOCKUP, { title: "Viewer entry", pages: [{ id: "live", title: "Live", fixtures: { [ROWS_FIXTURE]: ROWS }, tree: [
        { type: "KpiCard", options: { title: "Revenue", fetchUrl: LIVE.kpi, valueFormat: "currency" } },
        { type: "ChartCard", options: { title: "Sales", fetchUrl: LIVE.chart, valueFormat: "currency" }, children: [{ id: "chart", type: "ChartArea" }] },
        { type: "TableView", options: { caption: "Users", fetchUrl: `fixture:${ROWS_FIXTURE}`, rowIdKey: "_id", columns: { name: { name: "Name", type: "string" } } } },
      ] }] });
      await compiledPages(ctx, MOCKUP, 1);
      const admin = await ctx.tab("admin");
      await admin.signIn("admin");
      const url = new URL(`/mockup?name=${MOCKUP}&page=live`, admin.page.url()).href;
      const cookies = await admin.page.context().cookies();
      /** @type {ViewerEntry[]} */
      const colds = [];
      /** @type {ViewerEntry[]} */
      const warms = [];
      for (let run = 0; run < COLD_ENTRIES; run += 1) {
        const context = await ctx.browser.newContext({ viewport: admin.page.viewportSize() ?? undefined, locale: "en-US", colorScheme: "light" });
        await context.addCookies(cookies);
        colds.push(await viewerEntry(context, url));
        for (let again = 0; run === COLD_ENTRIES - 1 && again < WARM_ENTRIES; again += 1) warms.push(await viewerEntry(context, url));
        await context.close();
      }
      const [entry] = colds;
      const warm = warms[0];
      const byKind = (/** @type {ViewerEntry} */ { requests }) =>
        Object.fromEntries(Object.entries(Object.groupBy(requests, ({ kind, inPreview }) => `${inPreview ? "frame" : "page"} ${kind}`)).map(([key, list]) => [key, list?.length ?? 0]));
      const distinct = new Set(entry.requests.map(({ entry: line }) => line)).size;
      await ctx.verify("the cold entry stays under the request budget", [
        ctx.holds("the preview drew the data blocks", entry.states.length >= BLOCKS, JSON.stringify(entry.states)),
        ctx.holds(`fewer than ${COLD_ENTRY_MAX_REQUESTS} requests`, distinct < COLD_ENTRY_MAX_REQUESTS, JSON.stringify({ distinct, total: entry.requests.length, byKind: byKind(entry) })),
        ctx.holds("the requests of the cold entry", true, JSON.stringify(entry.requests.map(({ inPreview, entry: line }) => `${inPreview ? "frame" : "page"} ${line}`))),
        ctx.holds("the warm entry", true, JSON.stringify({ total: warm.requests.length, byKind: byKind(warm), warmDrawnMs: warms.map(({ drawnMs }) => drawnMs), coldDrawnMs: colds.map(({ drawnMs }) => drawnMs) })),
      ]);
    },
  },
];
