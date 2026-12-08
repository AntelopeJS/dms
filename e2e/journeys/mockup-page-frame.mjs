import { fieldOf, itemsOf, textOf } from "../mcp-bridge.mjs";
import { compiledPages, writeSpec } from "./mockups/spec.mjs";
import { PREVIEW_PATH } from "./mockups/preview.mjs";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 * @typedef {import("playwright-core").Page} Page
 * @typedef {import("playwright-core").Frame} Frame
 * @typedef {import("playwright-core").Locator} Locator
 */

const FRAME_TIMEOUT_MS = 30_000;
const TOAST_TIMEOUT_MS = 15_000;
/** How long the frame is left to react to a click or a key before its requests are read. */
const REACT_MS = 1_500;
const FROZEN_TOAST = /Preview: real content, interactions disabled|Aperçu : contenu réel, interactions désactivées/;
const THEME_ENTRY = /^(Theme|Thème)/;
const LANGUAGE_ENTRY = /^(Language|Langue)/;
const SETTINGS_ENTRY = /^(Settings|Paramètres)/;
/** The route the settings root page is opened on, `SETTINGS_ROOT_PAGE_ID` of the viewer. */
const SETTINGS_ROOT_PAGE = "~settings";
/** The writes the dashboard's own shell sends from any frame: its realtime session and the topics it subscribes to. */
const SHELL_WRITES = [/^POST \/api\/realtime\/session$/, /^POST \/api\/realtime\/subscribe\/[\w.-]+$/];
const ROWS = [
  { _id: "r1", name: "Ada" },
  { _id: "r2", name: "Grace" },
];

/**
 * @param {string} name The mockup's name
 * @param {string} title
 * @param {Partial<{ categories: unknown[], pages: unknown[] }>} [extra]
 * @returns {{ title: string, categories?: unknown[], pages: unknown[] }} A spec of one page with a table on fixtures
 */
function specOf(name, title, extra = {}) {
  const home = {
    id: "home",
    title: "Home",
    fixtures: { people: ROWS },
    tree: [
      {
        type: "TableView",
        options: { caption: "People", fetchUrl: "fixture:people", rowIdKey: "_id", columns: { name: { name: "Name", type: "string" } } },
      },
    ],
  };
  return { title, ...extra, pages: extra.pages ?? [home] };
}

/**
 * @param {Page} page The viewer
 * @returns {Frame | undefined} The preview frame, once it is on the page
 */
function previewFrame(page) {
  return page.frames().find((candidate) => candidate.url().includes(PREVIEW_PATH));
}

/**
 * Waits until the preview frame holds an element matching `selector`.
 *
 * @param {Page} page The viewer
 * @param {string} selector
 * @returns {Promise<Frame>} The frame
 */
async function frameWith(page, selector) {
  const deadline = Date.now() + FRAME_TIMEOUT_MS;
  for (;;) {
    const frame = previewFrame(page);
    const found = frame ? await frame.locator(selector).first().isVisible().catch(() => false) : false;
    if (frame && found) return frame;
    if (Date.now() > deadline) throw new Error(`the preview frame never drew ${selector}`);
    await page.waitForTimeout(250);
  }
}

/**
 * Where the centre of `target`, an element of the preview frame, is on the viewer's screen: the frame's box, scaled as the viewer scales its page, plus the element's box in the frame.
 *
 * @param {Page} page The viewer
 * @param {Locator} target An element of the preview frame
 * @returns {Promise<{ x: number, y: number }>} The point, in the viewer's viewport
 */
async function screenPointOf(page, target) {
  await target.scrollIntoViewIfNeeded();
  const inFrame = await target.evaluate((element) => {
    const box = element.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  });
  const outer = await page.locator(`iframe[src*="${PREVIEW_PATH}"]`).evaluate((element) => {
    if (!(element instanceof HTMLElement)) throw new Error("the preview frame is no element");
    const box = element.getBoundingClientRect();
    return { left: box.left, top: box.top, scale: element.offsetWidth > 0 ? box.width / element.offsetWidth : 1 };
  });
  return { x: outer.left + inFrame.x * outer.scale, y: outer.top + inFrame.y * outer.scale };
}

/**
 * Clicks the centre of an element of the preview frame with the real mouse.
 *
 * @param {Page} page The viewer
 * @param {Locator} target An element of the preview frame
 * @param {{ modifier?: "Control" }} [options] A key to hold while clicking
 */
async function mouseClick(page, target, options = {}) {
  const point = await screenPointOf(page, target);
  if (options.modifier) await page.keyboard.down(options.modifier);
  await page.mouse.click(point.x, point.y);
  if (options.modifier) await page.keyboard.up(options.modifier);
}

/**
 * Records every write the preview frame sends from now on, without the shell's own.
 *
 * @param {Page} page The viewer
 * @returns {string[]} The writes, as `METHOD /path`, filled as the frame sends them
 */
function recordFrameWrites(page) {
  /** @type {string[]} */
  const writes = [];
  page.on("request", (request) => {
    if (request.method() === "GET" || request.method() === "HEAD" || request.method() === "OPTIONS") return;
    const sender = request.frame();
    if (!sender.url().includes(PREVIEW_PATH)) return;
    const entry = `${request.method()} ${new URL(request.url()).pathname}`;
    if (!SHELL_WRITES.some((shell) => shell.test(entry))) writes.push(entry);
  });
  return writes;
}

/**
 * @param {Ctx} ctx
 * @param {string} name The mockup's name
 * @returns {Promise<string[]>} The ids of the real settings pages the mockup's state carries
 */
async function settingsPageIds(ctx, name) {
  const state = await ctx.api(`GET the ${name} mockup`, { method: "GET", path: `/api/mockup/${name}` });
  return itemsOf(fieldOf(fieldOf(state.body, "settings"), "pages")).map((entry) => textOf(fieldOf(entry, "id")));
}

/**
 * Turns the viewer's Preview on or off.
 *
 * @param {Page} page The viewer
 * @param {boolean} on The state asked for
 */
async function setPreview(page, on) {
  const toggle = page.locator("[data-dms-mockup-preview-toggle]");
  const pressed = (await toggle.getAttribute("aria-pressed")) === "true";
  if (pressed !== on) await toggle.click();
  await page.waitForFunction(
    (state) => document.querySelector("[data-dms-mockup-preview-toggle]")?.getAttribute("aria-pressed") === state,
    String(on),
  );
}

export const journeys = [
  {
    id: "mockup-page-frame-freezes-built-blocks",
    title: "in the viewer's page frame, a built block takes no click and no key, shows a read-only badge and a toast, and still lets a mocked table respond",
    entryPoint: "/mockup?name=page-frame-frozen",
    backend: "dev",
    async run(/** @type {Ctx} */ ctx) {
      const name = "page-frame-frozen";
      writeSpec(ctx, name, specOf(name, "Page frame frozen"));
      await ctx.verify("the mockup compiled", [ctx.equal("its pages", await compiledPages(ctx, name, 1), 1)], { critical: true });
      const settings = await settingsPageIds(ctx, name);
      const built = settings.find((id) => id.endsWith(".security")) ?? settings.find((id) => id.endsWith(".appearance")) ?? settings[0];
      await ctx.verify("the mockup's state carries the real settings pages", [ctx.holds("a settings page to open", built !== undefined, JSON.stringify(settings))], {
        critical: true,
      });

      const admin = await ctx.tab("admin");
      await admin.signIn("admin");
      const writes = recordFrameWrites(admin.page);
      const { page } = admin;

      await admin.goto(`/mockup?name=${name}&page=${encodeURIComponent(built)}`);
      const frame = await frameWith(page, "[data-dms-preview-frozen-layer]");
      await setPreview(page, true);
      const layer = frame.locator("[data-dms-preview-frozen-layer]").first();
      await mouseClick(page, layer);
      for (const key of ["Tab", "Enter", "Space"]) {
        await page.keyboard.press(key);
      }
      await page.waitForTimeout(REACT_MS);
      const toast = frame.getByText(FROZEN_TOAST).first();
      const toastShown = await toast.isVisible().catch(() => false);
      const cursor = await layer.evaluate((element) => getComputedStyle(element).cursor);
      const inertContent = await frame.locator("[data-dms-preview-frozen-content]").first().getAttribute("inert");
      const focusInside = await frame.evaluate(() => document.activeElement?.closest("[data-dms-preview-frozen-content]") != null);
      await ctx.verify("a click and the keys on a built block reach no backend, and say why", [
        ctx.equal("the frame sent no write", writes, []),
        ctx.holds("the toast shows in the frame", toastShown, FROZEN_TOAST.source),
        ctx.holds("the badge is drawn", (await frame.locator("[data-dms-preview-frozen-badge]").count()) > 0, "no badge"),
        ctx.equal("the layer's cursor", cursor, "not-allowed"),
        ctx.holds("the block's content is inert", inertContent !== null, String(inertContent)),
        ctx.holds("no key lands the focus in the block", !focusInside, "the focus is in the block"),
      ]);

      await toast.waitFor({ state: "hidden", timeout: TOAST_TIMEOUT_MS });
      await setPreview(page, false);
      await frame.locator("[data-dms-inspecting]").first().waitFor({ timeout: FRAME_TIMEOUT_MS });
      await mouseClick(page, frame.locator("[data-dms-preview-frozen-layer]").first(), { modifier: "Control" });
      const editToast = await frame
        .getByText(FROZEN_TOAST)
        .first()
        .waitFor({ state: "visible", timeout: TOAST_TIMEOUT_MS })
        .then(
          () => true,
          () => false,
        );
      await page.waitForTimeout(REACT_MS);
      await ctx.verify("a Ctrl click on a built block, in edit mode, only shows the notice", [
        ctx.holds("the toast shows in the frame", editToast, FROZEN_TOAST.source),
        ctx.equal("the frame sent no write", writes, []),
        ctx.equal("no block is selected", await page.locator("[data-dms-mockup-selection]").count(), 0),
      ]);

      await admin.goto(`/mockup?name=${name}&page=home`);
      await frameWith(page, "th[aria-sort]");
      await setPreview(page, true);
      const header = frame.locator("th[aria-sort]").first();
      const before = await header.getAttribute("aria-sort");
      await mouseClick(page, header);
      await page.waitForTimeout(REACT_MS);
      const after = await previewFrame(page)?.locator("th[aria-sort]").first().getAttribute("aria-sort");
      await ctx.verify("a mocked table on fixtures still responds to a click", [
        ctx.holds("its sorted header changed", after !== before, `${before} -> ${after}`),
        ctx.equal("it draws no frozen layer", await (previewFrame(page)?.locator("[data-dms-preview-frozen]").count() ?? 0), 0),
      ]);
    },
  },
  {
    id: "mockup-page-frame-profile-menu",
    title: "the profile menu at the foot of the page frame's sidebar opens under a real click, greys Theme out, keeps Language, and Settings opens the settings root in the viewer",
    entryPoint: "/mockup?name=page-frame-profile",
    backend: "dev",
    async run(/** @type {Ctx} */ ctx) {
      const name = "page-frame-profile";
      writeSpec(ctx, name, specOf(name, "Page frame profile"));
      await ctx.verify("the mockup compiled", [ctx.equal("its pages", await compiledPages(ctx, name, 1), 1)], { critical: true });
      const admin = await ctx.tab("admin");
      await admin.signIn("admin");
      const { page } = admin;
      await admin.goto(`/mockup?name=${name}&page=home`);
      const frame = await frameWith(page, '[data-dms-preview-navigation] [aria-haspopup="menu"]');
      await setPreview(page, true);
      const trigger = frame.locator('[data-dms-preview-navigation] [aria-haspopup="menu"]').last();
      await mouseClick(page, trigger);
      const menu = frame.locator('[role="menu"]').first();
      const opened = await menu
        .waitFor({ state: "visible", timeout: TOAST_TIMEOUT_MS })
        .then(
          () => true,
          () => false,
        );
      const theme = frame.getByRole("menuitem", { name: THEME_ENTRY }).first();
      const language = frame.getByRole("menuitem", { name: LANGUAGE_ENTRY }).first();
      const isDisabled = async (/** @type {Locator} */ item) =>
        (await item.getAttribute("aria-disabled")) === "true" || (await item.getAttribute("data-disabled")) !== null;
      await ctx.verify("the menu opens in the frame with Theme greyed out and Language active", [
        ctx.holds("a menu opens under the mouse", opened, "no [role=menu] in the frame"),
        ctx.holds("Theme is disabled", await isDisabled(theme), await theme.evaluate((element) => element.outerHTML).catch(() => "no Theme entry")),
        ctx.holds("Language is enabled", !(await isDisabled(language)), await language.evaluate((element) => element.outerHTML).catch(() => "no Language entry")),
      ]);

      await mouseClick(page, frame.getByRole("menuitem", { name: SETTINGS_ENTRY }).first());
      await page.waitForFunction((root) => decodeURIComponent(location.search).includes(`page=${root}`), SETTINGS_ROOT_PAGE, { timeout: FRAME_TIMEOUT_MS });
      await ctx.verify("Settings opens the settings root page in the viewer", [
        ctx.holds("the viewer is on the settings root", decodeURIComponent(page.url()).includes(`page=${SETTINGS_ROOT_PAGE}`), page.url()),
      ]);
    },
  },
  {
    id: "mockup-page-frame-section-menu-on-top",
    title: "in edit mode, the section menu of the last section paints over the New section button below it",
    entryPoint: "/mockup?name=page-frame-sections",
    backend: "dev",
    async run(/** @type {Ctx} */ ctx) {
      const name = "page-frame-sections";
      const page = (/** @type {string} */ id, /** @type {string} */ category) => ({
        id,
        title: id[0].toUpperCase() + id.slice(1),
        category,
        tree: [{ type: "KeyValueList", options: { items: [{ label: "Account", value: "ACME-0042" }] } }],
      });
      writeSpec(ctx, name, {
        title: "Page frame sections",
        categories: [
          { id: "sales", title: "Sales" },
          { id: "catalog", title: "Catalog" },
        ],
        pages: [page("orders", "sales"), page("products", "catalog")],
      });
      await ctx.verify("the mockup compiled", [ctx.equal("its pages", await compiledPages(ctx, name, 2), 2)], { critical: true });
      const admin = await ctx.tab("admin");
      await admin.signIn("admin");
      const { page: viewer } = admin;
      await admin.goto(`/mockup?name=${name}&page=orders`);
      const frame = await frameWith(viewer, "[data-dms-preview-section-menu]");
      await setPreview(viewer, false);
      await frame.locator("[data-dms-preview-section-new]").first().waitFor({ timeout: FRAME_TIMEOUT_MS });
      const menus = frame.locator("[data-dms-preview-section-menu]");
      await mouseClick(viewer, menus.last());
      const items = frame.locator('[role="menu"] [role="menuitem"]');
      await items.last().waitFor({ state: "visible", timeout: TOAST_TIMEOUT_MS });
      const hit = await frame.evaluate(() => {
        const entries = document.querySelectorAll('[role="menu"] [role="menuitem"]');
        const item = entries[entries.length - 1];
        if (!item) return { found: false, label: "", onTop: false, topmost: "" };
        const box = item.getBoundingClientRect();
        const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return {
          found: true,
          label: item.textContent?.trim() ?? "",
          onTop: top !== null && (top === item || item.contains(top)),
          topmost: top instanceof HTMLElement ? `${top.tagName.toLowerCase()} ${top.getAttribute("data-dms-preview-section-new") ?? top.textContent?.trim().slice(0, 40) ?? ""}` : "nothing",
        };
      });
      await ctx.verify("the Delete item of the last section's menu is the topmost element at its centre", [
        ctx.holds("the menu has its items", hit.found, "no menu item"),
        ctx.holds(`the "${hit.label}" item is on top`, hit.onTop, `topmost: ${hit.topmost}`),
      ]);
    },
  },
];
