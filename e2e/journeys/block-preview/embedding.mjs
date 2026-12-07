/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 */

import { CHANNEL, KPI, previewTab } from "./preview.mjs";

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

/** A page that frames /dms-preview and talks to it over postMessage. */
export const journeys = [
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
