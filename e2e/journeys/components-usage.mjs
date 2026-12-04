import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fieldOf, itemsOf, textOf } from "../mcp-bridge.mjs";
import { compiledPages, writeSpec } from "./mockups/spec.mjs";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 * @typedef {import("@playwright/test").Page} Page
 */

const MAX_PICKS = 16;
const BUTTON = "Button";
const PICK_TIMEOUT_MS = 3000;
const MODE_TIMEOUT_MS = 30_000;
const SKETCH = "Loyalty banner";
const REQUEST = "Rounder corners";
const PROBE = "E2eUsageProbe.vue";
const AA = 4.5;
const POLL_MS = 500;
const SETTLE_MS = 150;
/** How long the journey waits for the dev server's full reload of the editor once a component is added. */
const RELOAD_WAIT_MS = 10_000;

const SPEC = {
  title: "Components usage",
  pages: [
    {
      id: "orders",
      title: "Orders",
      fixtures: { orders: [{ _id: "o1", name: "Ada" }] },
      tree: [
        { type: "EmptyState", id: "orders-empty", options: { title: "No refunds yet", actions: [{ label: "Add a refund", to: "/orders" }] } },
        { type: "TableView", id: "orders-table", options: { caption: "Orders", fetchUrl: "fixture:orders", rowIdKey: "_id", columns: { name: { name: "Name", type: "string" } }, rowActions: { custom: [{ label: "Refund", target: { type: "external", url: "https://example.com" } }] } } },
      ],
    },
    { id: "home", title: "Home", tree: [{ type: "sketch", id: "loyalty", options: { html: "<p>Join</p>", caption: SKETCH } }] },
  ],
};

/**
 * @param {Page} page
 * @param {string} selector
 */
const shows = (page, selector) =>
  page.waitForSelector(selector, { state: "visible", timeout: MODE_TIMEOUT_MS }).then(
    () => true,
    () => false,
  );

/**
 * @param {Page} page
 * @param {string} mode
 */
async function switchMode(page, mode) {
  await page.locator('[data-dms-mockup-mode-switch] [role="radio"]', { hasText: mode }).click({ timeout: MODE_TIMEOUT_MS });
}

/**
 * Clicks the button atoms of the Pages preview, those of the page's content first, until the block toolbar offers to
 * tune a button. The click is dispatched on the element: the frame is drawn scaled down, and a click at a point of the
 * screen lands elsewhere in it.
 *
 * @param {Page} page
 */
async function pickAtomInPreview(page) {
  const iframe = page.locator('[data-dms-mockup-mode-view="pages"] iframe[src*="/dms-preview"]:visible').first();
  await iframe.waitFor({ timeout: MODE_TIMEOUT_MS });
  const frame = iframe.contentFrame();
  const atoms = frame.locator('[class*="dms-atom--button"]:visible');
  await atoms.first().waitFor({ timeout: MODE_TIMEOUT_MS });
  const inContent = await atoms.evaluateAll((elements) => elements.map((element) => element.closest("main") !== null));
  const order = [...inContent.keys()].sort((a, b) => Number(inContent[b]) - Number(inContent[a])).slice(0, MAX_PICKS);
  const tune = page.locator("[data-dms-mockup-tune]");
  const tried = [];
  for (const index of order) {
    await atoms.nth(index).dispatchEvent("click", undefined, { timeout: PICK_TIMEOUT_MS });
    const offered = await tune.waitFor({ state: "visible", timeout: PICK_TIMEOUT_MS }).then(
      () => true,
      () => false,
    );
    const label = offered ? ((await tune.textContent()) ?? "").trim() : "";
    if (label.endsWith(BUTTON)) return { tune: label, seen: "" };
    tried.push(`${index}:${label || ((await page.locator("[data-dms-mockup-selection]").count()) > 0 ? "block" : "none")}`);
  }
  return { tune: undefined, seen: `${inContent.length} atoms, tried ${tried.join(" ")}` };
}

/**
 * The buttons the dev server counts in the project's code, once it counts `expected` or the wait is over.
 *
 * @param {Ctx} ctx
 * @param {number} expected
 */
async function buttonsCounted(ctx, expected) {
  const deadline = Date.now() + MODE_TIMEOUT_MS;
  for (;;) {
    const answer = await ctx.api("GET the code usages", { method: "GET", path: "/api/mockup-design/usages" });
    const count = itemsOf(fieldOf(answer.body, "usages")).filter((usage) => textOf(fieldOf(usage, "atom")) === "button").length;
    if (count === expected || Date.now() > deadline) return count;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

/**
 * The texts of the mockup's notes, once one carries the composer's request or the wait is over: the composer
 * clears its input before the note is posted.
 *
 * @param {Ctx} ctx
 * @param {string} name
 */
async function pinnedRequests(ctx, name) {
  const deadline = Date.now() + MODE_TIMEOUT_MS;
  for (;;) {
    const notes = await ctx.api("GET the mockup's notes", { method: "GET", path: `/api/mockup/${name}/annotations` });
    const texts = itemsOf(fieldOf(notes.body, "annotations")).map((note) => textOf(fieldOf(note, "text")));
    if (texts.some((text) => text.endsWith(`: ${REQUEST}`)) || Date.now() > deadline) return texts;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

/** @param {Page} page */
const codeLines = (page) => page.locator("[data-dms-component-code-line]").count();

/**
 * The contrast of the first `selector` text against the first opaque background behind it, each colour read back
 * through a canvas pixel so any CSS colour space reads as sRGB.
 *
 * @param {Page} page
 * @param {string} selector
 */
const contrastOf = (page, selector) =>
  page.evaluate((target) => {
    const element = document.querySelector(target);
    if (!element) return 0;
    const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    if (!context) return 0;
    /** @param {string} css */
    const rgba = (css) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = css;
      context.fillRect(0, 0, 1, 1);
      return [...context.getImageData(0, 0, 1, 1).data];
    };
    /** @param {number[]} rgb */
    const luminance = (rgb) => {
      const [r = 0, g = 0, b = 0] = rgb.map((value) => {
        const channel = value / 255;
        return channel <= 0.039_28 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    let back = [255, 255, 255];
    for (let at = element; at; at = at.parentElement) {
      const color = rgba(getComputedStyle(at).backgroundColor);
      if ((color[3] ?? 0) > 250) {
        back = color.slice(0, 3);
        break;
      }
    }
    const fore = luminance(rgba(getComputedStyle(element).color).slice(0, 3));
    const behind = luminance(back);
    return (Math.max(fore, behind) + 0.05) / (Math.min(fore, behind) + 0.05);
  }, selector);

/**
 * Whether the first `selector` comes to lie inside the window, once the canvas's camera has eased onto it.
 *
 * @param {Page} page
 * @param {string} selector
 */
const onScreen = (page, selector) =>
  page
    .waitForFunction(
      (target) => {
        const box = document.querySelector(target)?.getBoundingClientRect();
        return !!box && box.width > 0 && box.left >= 0 && box.top >= 0 && box.right <= window.innerWidth && box.bottom <= window.innerHeight;
      },
      selector,
      { timeout: MODE_TIMEOUT_MS },
    )
    .then(
      () => true,
      () => false,
    );

/**
 * Selects what `selector` names on the Components canvas, wherever the camera is: the click is dispatched on the
 * element, as a card or a cell off screen takes no click at a point, then the camera eases onto the selection.
 *
 * @param {Page} page
 * @param {string} selector
 */
async function selectOnCanvas(page, selector) {
  await page.locator(selector).dispatchEvent("click", undefined, { timeout: MODE_TIMEOUT_MS });
  await onScreen(page, selector);
}

/** The title of the To create card on the Components canvas. */
const CARD_TITLE = '[data-dms-component-card="to_create"] [data-dms-component-card-title]';

/**
 * The contrast of `selector` once its colours have settled: the card eases its colours on a change of scheme, so
 * two readings in a row must agree.
 *
 * @param {Page} page
 * @param {string} selector
 */
async function settledContrast(page, selector) {
  const deadline = Date.now() + MODE_TIMEOUT_MS;
  let last = await contrastOf(page, selector);
  for (;;) {
    await page.waitForTimeout(SETTLE_MS);
    const next = await contrastOf(page, selector);
    if (Math.abs(next - last) < 0.01 || Date.now() > deadline) return next;
    last = next;
  }
}

/**
 * The contrast of the To create sketch's text and of its card's title, once settled.
 *
 * @param {import("@playwright/test").Page} page
 */
async function toCreateContrast(page) {
  return { sketch: await settledContrast(page, "[data-dms-design-to-create] p"), title: await settledContrast(page, CARD_TITLE) };
}

/** Tune from a page, where an atom is used in the mockup and in the project's code, and the way back to each place. */
export const journeys = [
  {
    id: "components-mode-tunes-from-a-page-and-goes-to-usage",
    frontend: "dev",
    backend: "dev",
    title: "a click on a button in a page offers to tune it, which opens the Components mode on that button; the inspector counts its uses in the mockup and in the project's Vue code, goes back to the block, lists the sketch left to create, pins a request to the agent, and counts a component added to the code after the dev server's reload, which keeps the mode and the selection",
    entryPoint: "/mockup?name=<mockup>, Pages then Components mode",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      const name = "components-usage";
      const probe = join(root, "frontend-vue", "app", "components", PROBE);
      writeSpec(ctx, name, SPEC);
      try {
        await ctx.verify("the mockup compiles", [ctx.equal("pages", await compiledPages(ctx, name, 2), 2)], { critical: true });
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        await tab.goto(`/mockup?name=${name}&page=orders`);

        const picked = await pickAtomInPreview(tab.page);
        await ctx.verify("a click on a button of a block offers to tune it on the block's toolbar", [ctx.holds("the toolbar names the button", (picked.tune ?? "").length > 0, picked.tune ?? picked.seen)], { critical: true });
        await tab.page.locator("[data-dms-mockup-tune]").click({ timeout: MODE_TIMEOUT_MS });
        const landed = await shows(tab.page, '[data-dms-component-card="buttons"][data-selected]');
        await ctx.verify("Tune opens the Components mode on the button's card, its variant in the inspector", [
          ctx.holds("the Buttons card is selected", landed, "selection"),
          ctx.holds("the inspector tunes a variant", await tab.page.locator("[data-dms-components-tuner]").isVisible(), "tuner"),
        ]);

        await tab.page.locator("[data-dms-tuner-rung=atom]").click({ timeout: MODE_TIMEOUT_MS });
        await tab.page.locator("[data-dms-component-places-summary]").click({ timeout: MODE_TIMEOUT_MS });
        const answer = await ctx.api("GET the code usages", { method: "GET", path: "/api/mockup-design/usages" });
        const buttons = itemsOf(fieldOf(answer.body, "usages")).filter((usage) => textOf(fieldOf(usage, "atom")) === "button").length;
        const listed = await codeLines(tab.page);
        await ctx.verify("All buttons lists every button the dev server counts in the project's code, beside the mockup's", [
          ctx.status(answer, 200),
          ctx.holds("the playground's code has buttons", buttons > 0, String(buttons)),
          ctx.equal("lines of code listed", listed, buttons),
          ctx.holds("places of the mockup listed", (await tab.page.locator("[data-dms-component-go-to]").count()) > 0, "go to"),
        ]);

        await tab.page.locator("[data-dms-component-go-to]").first().click({ timeout: MODE_TIMEOUT_MS });
        await ctx.verify("Go to opens the block in Pages, selected", [ctx.holds("the block is selected", await shows(tab.page, "[data-dms-mockup-selection]"), "selection")]);

        await switchMode(tab.page, "Components");
        await selectOnCanvas(tab.page, '[data-dms-component-card="to_create"]');
        const inView = await onScreen(tab.page, "[data-dms-design-to-create-go-to]");
        const sketchShown = await shows(tab.page, "[data-dms-design-to-create]");
        const sketchText = sketchShown ? ((await tab.page.locator("[data-dms-design-to-create]").first().textContent({ timeout: PICK_TIMEOUT_MS })) ?? "") : "";
        const light = await toCreateContrast(tab.page);
        await tab.page.keyboard.press("Shift+D");
        const darkened = await tab.page
          .waitForFunction(() => document.querySelector("[data-dms-mockup-mode-view=components] [data-dms-components-viewport]")?.classList.contains("dark") === true, undefined, { timeout: MODE_TIMEOUT_MS })
          .then(
            () => true,
            () => false,
          );
        const stillListed = await shows(tab.page, "[data-dms-design-to-create]");
        const dark = await toCreateContrast(tab.page);
        await ctx.verify("To create lists the mockup's sketch, readable on a light and a dark canvas", [
          ctx.holds("selecting the card brings it on screen", inView, "camera"),
          ctx.holds("the sketch is listed", sketchText.includes(SKETCH), sketchText),
          ctx.holds("AA on the light canvas", light.sketch >= AA, light.sketch.toFixed(2)),
          ctx.holds("the card's title reads AA on the light canvas", light.title >= AA, light.title.toFixed(2)),
          ctx.holds("the canvas viewport turns dark and still lists it", darkened && stillListed, `dark ${String(darkened)}, listed ${String(stillListed)}`),
          ctx.holds("AA on the dark canvas", dark.sketch >= AA, dark.sketch.toFixed(2)),
          ctx.holds("the card's title reads AA on the dark canvas", dark.title >= AA, dark.title.toFixed(2)),
        ]);
        await tab.page.keyboard.press("Shift+D");
        await onScreen(tab.page, "[data-dms-design-to-create-go-to]");
        await tab.page.locator("[data-dms-design-to-create-go-to]").click({ timeout: MODE_TIMEOUT_MS });
        const onSketch = await shows(tab.page, "[data-dms-mockup-selection]");
        await ctx.verify("its Go to selects the sketch on its page", [ctx.holds("the sketch is selected", onSketch && new URL(tab.page.url()).searchParams.get("page") === "home", tab.page.url())]);

        await switchMode(tab.page, "Components");
        await selectOnCanvas(tab.page, "[data-dms-workshop-sample='button:neutral-outline:rest']");
        await tab.page.locator("[data-dms-composer-input]").fill(REQUEST, { timeout: MODE_TIMEOUT_MS });
        await tab.page.locator("[data-dms-composer-input]").press("Enter", { timeout: MODE_TIMEOUT_MS });
        const pinned = await tab.page
          .waitForFunction(
            () => {
              const input = document.querySelector("[data-dms-composer-input]");
              return input instanceof HTMLTextAreaElement && input.value === "";
            },
            undefined,
            { timeout: MODE_TIMEOUT_MS },
          )
          .then(
            () => true,
            () => false,
          );
        const texts = await pinnedRequests(ctx, name);
        await ctx.verify("a request typed in the composer is pinned for the agent with its subject", [
          ctx.holds("the composer sent and cleared", pinned, "composer"),
          ctx.holds("a note carries the request", texts.some((text) => text.endsWith(`: ${REQUEST}`)), texts.join(" | ")),
        ]);

        const reloaded = tab.page.waitForEvent("load", { timeout: RELOAD_WAIT_MS }).then(
          () => true,
          () => false,
        );
        mkdirSync(join(root, "frontend-vue", "app", "components"), { recursive: true });
        writeFileSync(probe, '<template>\n  <UButton label="One" />\n  <UButton color="neutral" variant="ghost" label="Two" />\n</template>\n');
        const counted = await buttonsCounted(ctx, buttons + 2);
        const didReload = await reloaded;
        const modeKept = await shows(tab.page, '[data-dms-mockup-mode-view="components"]');
        const selectionKept = await shows(tab.page, '[data-dms-component-card="buttons"][data-selected]');
        await ctx.verify(
          "the dev server's reload keeps Components mode and the Buttons selection, from the URL",
          [
            ctx.holds("the dev server reloaded the page", didReload, "load event"),
            ctx.holds("mode and selection come back", modeKept && selectionKept, `mode ${String(modeKept)}, selection ${String(selectionKept)}, ${tab.page.url()}`),
          ],
          { critical: true },
        );
        await tab.page.locator("[data-dms-tuner-rung=atom]").click({ timeout: MODE_TIMEOUT_MS });
        await tab.page.locator("[data-dms-component-places-summary]").click({ timeout: MODE_TIMEOUT_MS });
        await tab.page.evaluate(() => window.dispatchEvent(new Event("focus")));
        const followed = await tab.page
          .waitForFunction((count) => document.querySelectorAll("[data-dms-component-code-line]").length === count, buttons + 2, { timeout: MODE_TIMEOUT_MS })
          .then(
            () => true,
            () => false,
          );
        await ctx.verify("a component added to the code counts on the dev server and in the editor", [
          ctx.equal("buttons the dev server counts", counted, buttons + 2),
          ctx.holds("two more lines of code listed", followed, String(await codeLines(tab.page))),
        ]);
      } finally {
        rmSync(probe, { force: true });
        rmSync(join(root, "mockups", name), { recursive: true, force: true });
      }
    },
  },
];
