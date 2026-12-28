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
const THEME_ENTRY = /^(Interface theme|Thème de l'interface)$/;
const LANGUAGE_ENTRY = /^(Language|Langue)/;
const SETTINGS_ENTRY = /^(Settings|Paramètres)/;
/** The button of a table that opens its options popover, which a mocked table on fixtures still answers. */
const TABLE_OPTIONS = 'button[aria-haspopup="dialog"]';
/** The user menu's trigger at the foot of the frame's sidebar, a row button. */
const PROFILE_TRIGGER = '[data-dms-preview-navigation] [data-dms-atom="rowButton"][aria-haspopup="menu"]';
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

/** The page frame of the viewer, which draws the page open; the Overview's frames are `frame=overview`. */
const PAGE_FRAME = `iframe[src*="${PREVIEW_PATH}"][src*="frame=page"]`;

/**
 * @param {Page} page The viewer
 * @returns {Frame | undefined} The viewer's page frame, once it is on the page
 */
function previewFrame(page) {
  return page.frames().find((candidate) => candidate.url().includes(PREVIEW_PATH) && new URL(candidate.url()).searchParams.get("frame") === "page");
}

/**
 * Waits until the preview frame takes clicks and holds an element matching `selector`. Until the viewer has the page
 * drawn, a click on the frame falls through to the canvas, though the frame already holds the page's blocks.
 *
 * @param {Page} page The viewer
 * @param {string} selector
 * @returns {Promise<Frame>} The frame
 */
async function frameWith(page, selector) {
  await page.locator('[data-dms-mockup-activation="drawn"]').waitFor({ timeout: FRAME_TIMEOUT_MS });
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
 * Where `inFrame`, a point of the page frame's viewport, is on the viewer's screen: the frame's box, scaled as the viewer scales its page.
 *
 * @param {Page} page The viewer
 * @param {{ x: number, y: number }} inFrame
 * @returns {Promise<{ x: number, y: number }>} The point, in the viewer's viewport
 */
async function screenPointAt(page, inFrame) {
  const outer = await page.locator(PAGE_FRAME).evaluate((element) => {
    if (!(element instanceof HTMLElement)) throw new Error("the preview frame is no element");
    const box = element.getBoundingClientRect();
    return { left: box.left, top: box.top, scale: element.offsetWidth > 0 ? box.width / element.offsetWidth : 1 };
  });
  return { x: outer.left + inFrame.x * outer.scale, y: outer.top + inFrame.y * outer.scale };
}

/**
 * Where the centre of `target`, an element of the page frame, is on the viewer's screen.
 *
 * @param {Page} page The viewer
 * @param {Locator} target An element of the page frame
 * @returns {Promise<{ x: number, y: number }>} The point, in the viewer's viewport
 */
async function screenPointOf(page, target) {
  await target.scrollIntoViewIfNeeded();
  const inFrame = await target.evaluate((element) => {
    const box = element.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  });
  return screenPointAt(page, inFrame);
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
 * Whether `target` shows within `TOAST_TIMEOUT_MS`.
 *
 * @param {Locator} target
 * @returns {Promise<boolean>}
 */
function appears(target) {
  return target.waitFor({ state: "visible", timeout: TOAST_TIMEOUT_MS }).then(
    () => true,
    () => false,
  );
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
    entryPoint: "/studio/page-frame-frozen",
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

      await admin.goto(`/studio/${name}?page=${encodeURIComponent(built)}`);
      const frame = await frameWith(page, "[data-dms-preview-frozen-layer]");
      await setPreview(page, true);
      const layer = frame.locator("[data-dms-preview-frozen-layer]").first();
      const toast = page.getByText(FROZEN_TOAST).first();
      await mouseClick(page, layer);
      const toastShown = await appears(toast);
      await frame.evaluate(() => {
        const control = document.querySelector("[data-dms-preview-frozen-content] :is(button, a[href], input, select, textarea, [tabindex])");
        if (control instanceof HTMLElement) control.focus();
      });
      for (const key of ["Enter", "Space"]) {
        await page.keyboard.press(key);
      }
      await page.waitForTimeout(REACT_MS);
      const cursor = await layer.evaluate((element) => getComputedStyle(element).cursor);
      const inertContent = await frame.locator("[data-dms-preview-frozen-content]").first().getAttribute("inert");
      const focusInside = await frame.evaluate(() => document.activeElement?.closest("[data-dms-preview-frozen-content]") != null);
      await ctx.verify("a click and the keys on a built block reach no backend, and say why", [
        ctx.equal("the frame sent no write", writes, []),
        ctx.holds("the toast shows in the viewer, outside the frame", toastShown, FROZEN_TOAST.source),
        ctx.holds("the badge is drawn", (await frame.locator("[data-dms-preview-frozen-badge]").count()) > 0, "no badge"),
        ctx.equal("the layer's cursor", cursor, "not-allowed"),
        ctx.holds("the block's content is inert", inertContent !== null, String(inertContent)),
        ctx.holds("no key lands the focus in the block", !focusInside, "the focus is in the block"),
      ]);

      await toast.waitFor({ state: "hidden", timeout: TOAST_TIMEOUT_MS });
      await setPreview(page, false);
      await frame.locator("[data-dms-inspecting]").first().waitFor({ timeout: FRAME_TIMEOUT_MS });
      await mouseClick(page, frame.locator("[data-dms-preview-frozen-layer]").first(), { modifier: "Control" });
      const editToast = await appears(toast);
      await page.waitForTimeout(REACT_MS);
      await ctx.verify("a Ctrl click on a built block, in edit mode, only shows the notice", [
        ctx.holds("the toast shows in the viewer, outside the frame", editToast, FROZEN_TOAST.source),
        ctx.equal("the frame sent no write", writes, []),
        ctx.equal("no block is selected", await page.locator("[data-dms-mockup-selection]").count(), 0),
      ]);

      await admin.goto(`/studio/${name}?page=home`);
      const mocked = await frameWith(page, `[data-dms-preview-block] ${TABLE_OPTIONS}`);
      await setPreview(page, true);
      const options = mocked.locator(`[data-dms-preview-block] ${TABLE_OPTIONS}`).first();
      await mouseClick(page, options);
      await page.waitForTimeout(REACT_MS);
      await ctx.verify("a mocked table on fixtures still responds to a click", [
        ctx.equal("its options open", await options.getAttribute("aria-expanded"), "true"),
        ctx.equal("it draws no frozen layer", await mocked.locator("[data-dms-preview-frozen]").count(), 0),
      ]);
    },
  },
  {
    id: "mockup-page-frame-profile-menu",
    title: "the profile menu at the foot of the page frame's sidebar opens under a real click, greys Theme out, keeps Language, and Settings opens the settings root in the viewer",
    entryPoint: "/studio/page-frame-profile",
    backend: "dev",
    async run(/** @type {Ctx} */ ctx) {
      const name = "page-frame-profile";
      writeSpec(ctx, name, specOf(name, "Page frame profile"));
      await ctx.verify("the mockup compiled", [ctx.equal("its pages", await compiledPages(ctx, name, 1), 1)], { critical: true });
      const admin = await ctx.tab("admin");
      await admin.signIn("admin");
      const { page } = admin;
      await admin.goto(`/studio/${name}?page=home`);
      const frame = await frameWith(page, PROFILE_TRIGGER);
      const trigger = frame.locator(PROFILE_TRIGGER);
      const menu = frame.locator('[role="menu"]').first();
      const opens = async () => {
        await mouseClick(page, trigger);
        return appears(menu);
      };
      await setPreview(page, false);
      const openedInEdit = await opens();
      await page.keyboard.press("Escape");
      await menu.waitFor({ state: "hidden", timeout: TOAST_TIMEOUT_MS });
      await setPreview(page, true);
      const opened = await opens();
      await ctx.verify("the menu opens under a real click in edit mode and in Preview", [
        ctx.holds("it opens in edit mode", openedInEdit, "no [role=menu] in the frame"),
        ctx.holds("it opens in Preview", opened, "no [role=menu] in the frame"),
      ]);
      const theme = frame.getByRole("menuitem", { name: THEME_ENTRY }).first();
      const language = frame.getByRole("menuitem", { name: LANGUAGE_ENTRY }).first();
      const isDisabled = async (/** @type {Locator} */ item) =>
        (await item.getAttribute("aria-disabled", { timeout: FRAME_TIMEOUT_MS })) === "true" || (await item.getAttribute("data-disabled", { timeout: FRAME_TIMEOUT_MS })) !== null;
      await ctx.verify("the menu greys Theme out and keeps Language active", [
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
    entryPoint: "/studio/page-frame-sections",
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
      await admin.goto(`/studio/${name}?page=orders`);
      const frame = await frameWith(viewer, "[data-dms-preview-section-menu]");
      await setPreview(viewer, false);
      await frame.locator("[data-dms-preview-section-new]").first().waitFor({ timeout: FRAME_TIMEOUT_MS });
      const menus = frame.locator("[data-dms-preview-section-menu]");
      await mouseClick(viewer, menus.last());
      const items = frame.locator('[role="menu"] [role="menuitem"]');
      await items.last().waitFor({ state: "visible", timeout: TOAST_TIMEOUT_MS });
      const insideSidebar = await frame.evaluate(() => document.querySelector('[role="menu"]')?.closest("[data-dms-preview-navigation]") != null);
      await ctx.verify("the section menu is drawn over the sidebar, not inside its isolated stacking", [
        ctx.holds("the menu sits outside the sidebar's own stacking, so the New section button cannot paint over it", !insideSidebar, "the menu is inside the sidebar"),
      ]);
      const overlap = await frame.evaluate(() => {
        const entries = document.querySelectorAll('[role="menu"] [role="menuitem"]');
        const item = entries[entries.length - 1]?.getBoundingClientRect();
        const button = document.querySelector("[data-dms-preview-section-new]")?.getBoundingClientRect();
        if (!item || !button) return undefined;
        const box = { top: Math.max(item.top, button.top), bottom: Math.min(item.bottom, button.bottom), left: Math.max(item.left, button.left), right: Math.min(item.right, button.right) };
        return box.top < box.bottom && box.left < box.right ? { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 } : undefined;
      });
      await ctx.verify("the Delete item of the last section's menu opens over the New section button", [ctx.holds("they overlap", overlap !== undefined, "no overlap to press")], {
        critical: true,
      });
      if (!overlap) return;
      const point = await screenPointAt(viewer, overlap);
      await viewer.mouse.click(point.x, point.y);
      const deleting = await appears(viewer.locator("[data-dms-mockup-section-delete-confirm]"));
      await ctx.verify("a press where Delete covers the New section button is a press on Delete", [
        ctx.holds("the section's delete confirmation opens", deleting, "no delete confirmation"),
        ctx.equal("no new section is being named", await frame.locator("[data-dms-preview-section-new-name]").count(), 0),
      ]);
    },
  },
];
