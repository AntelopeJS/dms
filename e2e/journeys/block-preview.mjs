/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 */

import { readFileSync } from "node:fs";
import { fieldOf, isRecord, parseJson } from "../mcp-bridge.mjs";

const STARTERS = new URL("../../packages/dms/frontend-vue/tests/fixtures/mockup-starters/nodes.json", import.meta.url);
const NOT_DRAWN_TEXT = /Server error|is not iterable|Cannot read properties|is not a registered block type|reads a backend resource, which a preview does not have|was not drawn/;
const SITE_PATH_OR_URL = /^(\/|[a-z][a-z0-9+.-]*:)/i;

/**
 * The nodes the /mockup Add tab starts each block as, but those reading a mockup fixture, which only the dev mockup
 * engine serves, and those whose `fetchUrl` is a label for the user to replace, such as Guard's "Data source", which
 * the preview refuses by design.
 */
function starterNodes() {
  const starters = parseJson(readFileSync(STARTERS, "utf8"));
  const types = isRecord(starters) ? Object.keys(starters) : [];
  return types
    .map((type) => ({ type, node: fieldOf(fieldOf(starters, type), "node") }))
    .filter(({ node }) => {
      if (node === undefined) return false;
      const json = JSON.stringify(node);
      const urls = [...json.matchAll(/"fetchUrl":"([^"]*)"/g)].map((match) => match[1]);
      return !json.includes('"fixture:') && urls.every((url) => SITE_PATH_OR_URL.test(url));
    });
}

const CHANNEL = "dms-preview";
const KPI = { type: "KpiCard", options: { title: "Revenue", staticValue: 48200, staticDelta: 12.4, showDelta: true } };

function stateParam(state) {
  return Buffer.from(JSON.stringify(state)).toString("base64url");
}

async function previewTab(/** @type {Ctx} */ ctx) {
  return ctx.tab("stranger", "preview");
}

function embedderHtml(webUrl) {
  const record = "window.received = []; window.addEventListener('message', (event) => window.received.push(event.data));";
  return `<!doctype html><html><body><script>${record}</script><iframe id="preview" src="${webUrl}/dms-preview" style="width:800px;height:400px"></iframe></body></html>`;
}

/**
 * Opens a page at `url` whose content is `embedderHtml`, so the embedding page lives on that origin.
 * @param {import("@playwright/test").Page} page
 * @param {string} url
 * @param {string} webUrl
 */
async function openEmbedder(page, url, webUrl) {
  await page.route(url, (route) => route.fulfill({ contentType: "text/html", body: embedderHtml(webUrl) }));
  await page.goto(url);
}

/**
 * The page-side expression that is true once the embedding page has recorded a message of `type` on the preview channel.
 * @param {string} type
 */
function recordedMessage(type) {
  return `window.received.some((data) => data?.channel === ${JSON.stringify(CHANNEL)} && data.type === ${JSON.stringify(type)})`;
}

/** A page of the dashboard's own origin that frames the preview, for the journeys that talk to it. */
async function openOwnEmbedder(/** @type {Ctx} */ ctx, /** @type {import("@playwright/test").Page} */ page) {
  const url = `${ctx.state.webUrl}/preview-variables-embedder`;
  await page.route(url, (route) => route.fulfill({ contentType: "text/html", body: embedderHtml(ctx.state.webUrl) }));
  await page.goto(url);
}

/**
 * Posts `message` on the preview channel to the frame, from the embedding page.
 * @param {import("@playwright/test").Page} page
 * @param {string} origin
 * @param {Record<string, unknown>} message
 */
async function postToPreview(page, origin, message) {
  await page.evaluate(
    ({ channel, message, origin }) => {
      const frame = document.getElementById("preview");
      if (!(frame instanceof HTMLIFrameElement) || !frame.contentWindow) throw new Error("the preview frame is missing");
      frame.contentWindow.postMessage({ channel, ...message }, origin);
    },
    { channel: CHANNEL, message, origin },
  );
}

const LIGHT_BG = "rgb(250, 235, 215)";
const DARK_BG = "rgb(25, 25, 112)";

/** The public /dms-preview page and the block types API behind it. */
export const journeys = [
  {
    id: "preview-renders-state",
    title: "a KpiCard tree in ?state= renders without the dashboard chrome, also after a reload",
    entryPoint: "/dms-preview?state=<base64url JSON>",
    onboard: false,
    async run(/** @type {Ctx} */ ctx) {
      const tab = await previewTab(ctx);
      await tab.goto(`/dms-preview?state=${stateParam({ tree: KPI })}`);
      await ctx.verify("the card shows its title, value and delta", [
        tab.shows(/Revenue/i),
        tab.shows(/48\.2K/),
        tab.shows(/\+12\.4%/),
        tab.visible({ role: "navigation" }, { hidden: true }),
      ]);
      await tab.reload();
      await ctx.verify("the state in the URL draws the same card after a reload", [tab.shows(/48\.2K/)]);
    },
  },
  {
    id: "preview-refuses-unknown-and-remote",
    title: "an unregistered block type and an off-site fetchUrl render inline notices instead of blocks",
    entryPoint: "/dms-preview?state=",
    onboard: false,
    async run(/** @type {Ctx} */ ctx) {
      const tab = await previewTab(ctx);
      const tree = [{ type: "NoSuchBlock" }, { type: "KpiCard", options: { title: "Remote", fetchUrl: "https://example.com/data" } }];
      const requests = [];
      tab.page.on("request", (request) => requests.push(request.url()));
      await tab.goto(`/dms-preview?state=${stateParam({ tree })}`);
      await ctx.verify("each refused node says why", [
        tab.shows(/“NoSuchBlock” is not a registered block type/),
        tab.shows(/KpiCard was not drawn: “https:\/\/example\.com\/data” is not a path this preview may read/),
      ]);
      await ctx.verify("the page never called the off-site URL", [
        ctx.holds("no request to example.com", !requests.some((url) => url.startsWith("https://example.com")), requests.filter((url) => !url.startsWith(ctx.state.webUrl)).join(", ") || "none off-site"),
      ]);
    },
  },
  {
    id: "preview-refuses-unsafe-rendering",
    title: "a tree whose options write markup, script or style, or fill a slot its block lacks, renders notices and runs nothing",
    entryPoint: "/dms-preview?state=<tree carrying the attacks>",
    onboard: false,
    async run(/** @type {Ctx} */ ctx) {
      const tab = await previewTab(ctx);
      const xss = '<img src="x" onerror="document.body.dataset.pwn = \'ran\'"><b id="injected">pwn</b>';
      const ownProto = parseJson(`{"type":"KpiCard","options":{"title":"Prototype","__proto__":{"innerHTML":${JSON.stringify(xss)}}}}`);
      const tree = [
        { type: "NoSuchBlock", options: { innerHTML: xss } },
        { componentName: "DmsTableRoot" },
        { type: "KpiCard", options: { title: "Injected", innerHTML: xss } },
        { type: "KpiCard", options: { title: "Clicked", onclick: "document.body.dataset.pwn = 'clicked'" } },
        { type: "HStack", options: { spacing: "0;background:url(https://example.invalid/leak)" }, children: [KPI] },
        { type: "Card", children: [{ ...KPI, slot: "evil" }] },
        ownProto,
      ];
      /** @type {string[]} */
      const warnings = [];
      tab.page.on("console", (message) => {
        if (/hydrat/i.test(message.text())) warnings.push(message.text());
      });
      /** @type {string[]} */
      const requests = [];
      tab.page.on("request", (request) => requests.push(request.url()));
      await tab.goto(`/dms-preview?state=${stateParam({ tree })}`);
      await ctx.verify("each refused node says why", [
        tab.shows(/“NoSuchBlock” is not a registered block type/),
        tab.shows(/“DmsTableRoot” is not a registered block type/),
        tab.shows(/KpiCard was not drawn: its “innerHTML” option would write markup, a script or a style into the page/),
        tab.shows(/KpiCard was not drawn: its “onclick” option/),
        tab.shows(/KpiCard was not drawn: its “__proto__” option/),
        tab.shows(/A block was not drawn: Card has no “evil” slot/),
        tab.shows(/48\.2K/),
      ]);
      const page = await tab.page.evaluate(() => ({
        handled: document.body.dataset.pwn ?? "none",
        injected: document.querySelectorAll("#injected, img[onerror], [onclick], script.dms-card").length,
        leaks: [...document.querySelectorAll(".dms-hstack")].filter((stack) => /background/.test(stack.getAttribute("style") ?? "")).length,
      }));
      await ctx.verify("nothing the tree carried runs, loads or styles the page", [
        ctx.holds("no handler ran", page.handled === "none", page.handled),
        ctx.holds("no injected element or handler attribute", page.injected === 0, page.injected),
        ctx.holds("no stack style carries a second declaration", page.leaks === 0, page.leaks),
        ctx.holds("no request to example.invalid", !requests.some((url) => url.includes("example.invalid")), requests.filter((url) => url.includes("example.invalid")).join(", ") || "none"),
        ctx.holds("no hydration warning", warnings.length === 0, warnings.join(" | ") || "none"),
      ]);
    },
  },
  {
    id: "preview-draws-a-composition",
    title: "a Composition draws its atoms, and a notice in place of each node outside its atom's contract",
    entryPoint: "/dms-preview?state=<a Composition of atoms and attacks>",
    onboard: false,
    async run(/** @type {Ctx} */ ctx) {
      const tab = await previewTab(ctx);
      const xss = '<img src="x" onerror="document.body.dataset.pwn = \'ran\'"><b id="injected">pwn</b>';
      const tree = {
        component: "DmsCardPanel",
        props: { title: "Loyalty programme" },
        slots: { footer: ["Tiers update every night."] },
        children: [
          { component: "DmsStatusPill", props: { label: "Gold", tone: "warning" } },
          { component: "x-evil", props: { innerHTML: xss } },
          { component: "DmsEyebrowLabel", props: { innerHTML: xss } },
          { component: "DmsStatusPill", props: { onclick: "document.body.dataset.pwn = 'clicked'" } },
          { component: "DmsCardPanel", props: { as: "script" } },
          { component: "DmsHStack", props: { spacing: "0;background:url(https://example.invalid/leak)" } },
          { component: "DmsTableRoot" },
          { component: "DmsIconWell", slots: { footer: [xss] } },
        ],
      };
      /** @type {string[]} */
      const warnings = [];
      tab.page.on("console", (message) => {
        if (/hydrat/i.test(message.text())) warnings.push(message.text());
      });
      /** @type {string[]} */
      const requests = [];
      tab.page.on("request", (request) => requests.push(request.url()));
      await tab.goto(`/dms-preview?state=${stateParam({ tree: [{ type: "Composition", options: { tree } }] })}`);
      await ctx.verify("the atoms draw, and each refused node says why", [
        tab.shows(/Loyalty programme/i),
        tab.shows(/Gold/),
        tab.shows(/Tiers update every night\./),
        tab.shows(/“x-evil” is not a registered component/),
        tab.shows(/DmsEyebrowLabel was not drawn: its “innerHTML” prop/),
        tab.shows(/DmsStatusPill was not drawn: its “onclick” prop/),
        tab.shows(/DmsCardPanel was not drawn: its “as” prop/),
        tab.shows(/DmsHStack was not drawn: its “spacing” prop/),
        tab.shows(/“DmsTableRoot” is not a registered component/),
        tab.shows(/A block was not drawn: DmsIconWell has no “footer” slot/),
      ]);
      const page = await tab.page.evaluate(() => ({
        handled: document.body.dataset.pwn ?? "none",
        injected: document.querySelectorAll("#injected, img[onerror], [onclick], script.dms-card, x-evil").length,
      }));
      await ctx.verify("nothing the composition carried runs, loads or styles the page", [
        ctx.holds("no handler ran", page.handled === "none", page.handled),
        ctx.holds("no injected element or handler attribute", page.injected === 0, page.injected),
        ctx.holds("no request to example.invalid", !requests.some((url) => url.includes("example.invalid")), requests.filter((url) => url.includes("example.invalid")).join(", ") || "none"),
        ctx.holds("no hydration warning", warnings.length === 0, warnings.join(" | ") || "none"),
      ]);
    },
  },
  {
    id: "preview-refuses-unsafe-option-values",
    title: "a tree whose block options carry markup, style declarations or script links draws the blocks and runs nothing",
    entryPoint: "/dms-preview?state=<tree whose options carry the values>",
    onboard: false,
    async run(/** @type {Ctx} */ ctx) {
      const tab = await previewTab(ctx);
      const xss = '<img src="x" onerror="document.body.dataset.pwn = \'ran\'"><b id="injected">pwn</b>';
      const leak = "0;background:url(https://example.invalid/leak)";
      const script = "javascript:document.body.dataset.pwn = 'clicked'";
      const tree = [
        {
          type: "Grid",
          options: { gap: `1px} </style>${xss}<style> {`, minColumnWidth: leak },
          children: [{ type: "GridRow", children: [KPI, KPI, KPI] }],
        },
        { type: "Placeholder", options: { label: "Sized", height: leak, width: leak } },
        {
          type: "KeyValueList",
          options: {
            items: [
              { label: "Status", value: "Paid", type: "status", tone: "x);background:url(https://example.invalid/leak);--y:(" },
              { label: "Docs", value: "Read the docs", to: script },
            ],
          },
        },
        {
          type: "EmptyState",
          options: {
            title: "No orders",
            actions: [
              { label: "Run", onclick: "document.body.dataset.pwn = 'ran'" },
              { label: "Open orders", to: script },
            ],
          },
        },
      ];
      /** @type {string[]} */
      const warnings = [];
      tab.page.on("console", (message) => {
        if (/hydrat/i.test(message.text())) warnings.push(message.text());
      });
      /** @type {string[]} */
      const requests = [];
      tab.page.on("request", (request) => requests.push(request.url()));
      await tab.goto(`/dms-preview?state=${stateParam({ tree })}`);
      await ctx.verify("the blocks draw with what their options may hold", [
        tab.shows(/48\.2K/),
        tab.shows(/Sized/),
        tab.shows(/Paid/),
        tab.shows(/Read the docs/),
        tab.shows(/Open orders/),
      ]);
      await tab.page.getByText("Read the docs").click();
      await tab.page.getByText("Open orders").click();
      const page = await tab.page.evaluate(() => ({
        handled: document.body.dataset.pwn ?? "none",
        injected: document.querySelectorAll("#injected, img[onerror], [onclick]").length,
        schemes: [...document.body.querySelectorAll("a[href]")]
          .map((node) => new URL(node.getAttribute("href") ?? "", location.href).protocol)
          .filter((scheme) => !["http:", "https:", "mailto:", "tel:"].includes(scheme)),
        leaks: [...document.body.querySelectorAll("[style], style")].filter((node) =>
          /example\.invalid/.test(node.getAttribute("style") ?? node.textContent ?? ""),
        ).length,
      }));
      await ctx.verify("nothing the options carried runs, loads or styles the page", [
        ctx.holds("no handler ran", page.handled === "none", page.handled),
        ctx.holds("no injected element or handler attribute", page.injected === 0, page.injected),
        ctx.holds("no link opens another scheme", page.schemes.length === 0, page.schemes.join(", ") || "none"),
        ctx.holds("no style carries a second declaration", page.leaks === 0, page.leaks),
        ctx.holds("no request to example.invalid", !requests.some((url) => url.includes("example.invalid")), requests.filter((url) => url.includes("example.invalid")).join(", ") || "none"),
        ctx.holds("no hydration warning", warnings.length === 0, warnings.join(" | ") || "none"),
      ]);
    },
  },
  {
    id: "preview-empty-and-unreadable",
    title: "no state says there is nothing to preview, and an unreadable state says so",
    entryPoint: "/dms-preview with no or a malformed ?state=",
    onboard: false,
    async run(/** @type {Ctx} */ ctx) {
      const tab = await previewTab(ctx);
      await tab.goto("/dms-preview");
      await ctx.verify("the empty page says there is nothing to preview", [tab.shows(/Nothing to preview yet/)]);
      await tab.goto("/dms-preview?state=not-base64-json");
      await ctx.verify("a malformed state is reported", [tab.shows(/The preview state could not be read/)]);
    },
  },
  {
    id: "preview-postmessage-render",
    title: "a page of the dashboard draws a tree through postMessage after the frame says it is ready, and another site cannot frame it",
    entryPoint: "/dms-preview in an iframe, postMessage channel dms-preview",
    onboard: false,
    async run(/** @type {Ctx} */ ctx) {
      const tab = await previewTab(ctx);
      await openEmbedder(tab.page, "http://embedder.test/", ctx.state.webUrl);
      const heardElsewhere = await tab.page
        .waitForFunction(recordedMessage("ready"), undefined, { timeout: 10_000 })
        .then(() => true, () => false);
      await ctx.verify("a page on another origin cannot frame the preview", [
        ctx.holds("the other origin heard nothing", !heardElsewhere, heardElsewhere ? "ready reached it" : "no message"),
      ]);
      await openEmbedder(tab.page, `${ctx.state.webUrl}/preview-embedder`, ctx.state.webUrl);
      const ready = await tab.page
        .waitForFunction(recordedMessage("ready"), undefined, { timeout: 30_000 })
        .then(() => true, () => false);
      await tab.page.evaluate(
        ({ channel, tree, origin }) => {
          const frame = document.getElementById("preview");
          if (!(frame instanceof HTMLIFrameElement) || !frame.contentWindow) throw new Error("the preview frame is missing");
          frame.contentWindow.postMessage({ channel, type: "render", tree }, origin);
        },
        { channel: CHANNEL, tree: KPI, origin: ctx.state.webUrl },
      );
      const frame = tab.page.frameLocator("#preview");
      const drawn = await frame
        .getByText("48.2K")
        .waitFor({ timeout: 15_000 })
        .then(() => true, () => false);
      await tab.snapshot("the embedding page after render");
      await ctx.verify("the frame announces ready and draws the posted tree", [
        ctx.holds("the frame posted ready", ready, ready),
        ctx.holds("the posted KpiCard is drawn", drawn, drawn),
        ctx.holds("the frame reported its height", await tab.page.evaluate(recordedMessage("resize")), "resize message"),
      ]);
    },
  },
  {
    id: "preview-renders-every-starter",
    title: "every block the /mockup Add tab places draws in the preview without crashing it",
    entryPoint: "/dms-preview?state=<one starter node>",
    onboard: false,
    knownFailures: {
      "the Form starter draws": "/dms-preview answers 500 for the Form starter: Cannot read properties of undefined (reading 'map')",
    },
    async run(/** @type {Ctx} */ ctx) {
      const tab = await previewTab(ctx);
      /** @type {string[]} */
      const errors = [];
      tab.page.on("pageerror", (error) => errors.push(error.message));
      /** @type {Map<string, string>} */
      const crashed = new Map();
      const starters = starterNodes();
      for (const { type, node } of starters) {
        const before = errors.length;
        await tab.goto(`/dms-preview?state=${stateParam({ tree: [node] })}`);
        const drawn = await tab.page.locator("[data-dms-block-preview]").waitFor({ state: "attached", timeout: 30_000 }).then(() => true, () => false);
        await tab.page.waitForTimeout(500);
        const text = await tab.page.evaluate(() => document.body.innerText);
        if (!drawn || errors.length > before || NOT_DRAWN_TEXT.test(text)) crashed.set(type, errors.slice(before).join("; ") || text.match(NOT_DRAWN_TEXT)?.[0] || "no preview drawn");
      }
      await ctx.verify("no starter crashes the preview", [
        ctx.holds(`${starters.length} starters drawn`, starters.length > 30, starters.length),
        ...starters.map(({ type }) => ctx.holds(`the ${type} starter draws`, !crashed.has(type), crashed.get(type) ?? "drawn")),
      ]);
    },
  },
  {
    id: "preview-variables-live",
    title: "the CSS variables an embedding page posts repaint the drawn page without a reload, by the closest scheme, and a value that would break out is refused",
    entryPoint: "/dms-preview in an iframe, postMessage type variables",
    onboard: false,
    async run(/** @type {Ctx} */ ctx) {
      const tab = await previewTab(ctx);
      const origin = ctx.state.webUrl;
      await openOwnEmbedder(ctx, tab.page);
      await tab.page.waitForFunction(recordedMessage("ready"), undefined, { timeout: 30_000 });
      await postToPreview(tab.page, origin, { type: "render", tree: KPI, theme: "light" });
      const frame = tab.page.frameLocator("#preview");
      await frame.getByText("48.2K").waitFor({ timeout: 15_000 });
      const preview = tab.page.frames().find((candidate) => candidate.url().startsWith(`${origin}/dms-preview`));
      if (!preview) throw new Error("the preview frame is not loaded");
      await preview.evaluate(() => {
        document.documentElement.dataset.stayedLoaded = "";
        document.querySelector("[data-dms-block-preview] *")?.setAttribute("data-drawn-card", "");
      });
      const painted = () =>
        preview.evaluate(() => {
          const nested = document.createElement("div");
          nested.className = "dark";
          document.body.append(nested);
          const read = (/** @type {Element} */ element) => getComputedStyle(element).getPropertyValue("--ui-bg").trim();
          const reads = { root: read(document.documentElement), nestedDark: read(nested), body: getComputedStyle(document.body).backgroundColor };
          nested.remove();
          return { ...reads, stayedLoaded: "stayedLoaded" in document.documentElement.dataset, sameCard: document.querySelector("[data-drawn-card]") !== null };
        });
      const before = await painted();
      await postToPreview(tab.page, origin, { type: "variables", variables: { light: { "--ui-bg": LIGHT_BG }, dark: { "--ui-bg": DARK_BG } } });
      await preview.waitForFunction((value) => getComputedStyle(document.body).backgroundColor === value, LIGHT_BG, { timeout: 5_000 }).catch(() => undefined);
      const after = await painted();
      await tab.snapshot("the preview after the variables");
      await ctx.verify("the posted light value paints the page, a dark part reads the dark value, and nothing reloaded or redrew", [
        ctx.holds("the page background changed to the posted light value", after.body === LIGHT_BG && before.body !== LIGHT_BG, `${before.body} → ${after.body}`),
        ctx.holds("the root reads the light value", after.root === LIGHT_BG, after.root),
        ctx.holds("a .dark element inside the light page reads the dark value", after.nestedDark === DARK_BG, after.nestedDark),
        ctx.holds("the frame did not reload", after.stayedLoaded, after.stayedLoaded),
        ctx.holds("the drawn card is the same element", after.sameCard, after.sameCard),
      ]);
      await postToPreview(tab.page, origin, { type: "theme", theme: "dark" });
      await preview.waitForFunction((value) => getComputedStyle(document.body).backgroundColor === value, DARK_BG, { timeout: 5_000 }).catch(() => undefined);
      const dark = await painted();
      await postToPreview(tab.page, origin, { type: "variables", variables: { dark: { "--ui-bg": "red;} body{display:none" } } });
      await tab.page.waitForTimeout(300);
      const refused = await painted();
      await ctx.verify("the dark theme takes the dark value, and a value that would end its declaration changes nothing", [
        ctx.holds("the dark page paints the posted dark value", dark.body === DARK_BG, dark.body),
        ctx.holds("the refused set left the last one in place", refused.body === DARK_BG && refused.root === DARK_BG, `${refused.body} / ${refused.root}`),
        ctx.holds("the card still shows", await frame.getByText("48.2K").isVisible(), "48.2K visible"),
      ]);
    },
  },
];
