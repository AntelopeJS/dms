const SELECT_TIMEOUT_MS = 30_000;
const LISTED_TIMEOUT_MS = 2_000;
const SEARCH_DIALOG = "[data-dms-mockup-search-dialog]";
const COMPONENT_KIND = /^(atom|molecule|organism|composition)$/;
/** The zoom a card is read at past its name tile. */
const READABLE_ZOOM = 0.6;
const ZOOM_STEPS = 80;
/** How long the camera has to bring a picked card inside the window before the fit tool does. */
const SETTLE_MS = 3_000;

/** @param {string} text */
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** @param {import("@playwright/test").Page} page */
export const zoomOf = (page) =>
  page.evaluate(() => parseFloat(getComputedStyle(document.querySelector("[data-dms-components-world]") ?? document.body).getPropertyValue("--dms-zoom")) || 1);

/**
 * Zooms the canvas with Ctrl and the wheel over what `selector` names until it reads past its name tile.
 *
 * @param {import("@playwright/test").Page} page
 * @param {string} selector
 */
async function zoomOnto(page, selector) {
  for (let step = 0; step < ZOOM_STEPS && (await zoomOf(page)) < READABLE_ZOOM; step += 1) {
    const box = await page.locator(selector).first().boundingBox();
    if (!box) return;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -20);
    await page.keyboard.up("Control");
  }
}

/**
 * Picks the component `name` in the mockup search, which eases the camera onto its card; false, with the search closed
 * again, when the search lists no component of that name.
 *
 * @param {import("@playwright/test").Page} page
 * @param {string} name
 */
async function pickInSearch(page, name) {
  await page.keyboard.press("ControlOrMeta+k");
  await page.locator(`${SEARCH_DIALOG} input`).fill(name, { timeout: SELECT_TIMEOUT_MS });
  const item = page
    .locator(`${SEARCH_DIALOG} [role="option"]`)
    .filter({ has: page.locator('[data-slot="itemLabelBase"]', { hasText: new RegExp(`^${escapeRegExp(name)}$`) }) })
    .filter({ has: page.locator('[data-slot="itemLabelSuffix"]', { hasText: COMPONENT_KIND }) })
    .first();
  const isListed = await item.waitFor({ timeout: LISTED_TIMEOUT_MS }).then(
    () => true,
    () => false,
  );
  if (isListed) await item.click({ timeout: SELECT_TIMEOUT_MS });
  else await page.keyboard.press("Escape");
  await page.locator(SEARCH_DIALOG).waitFor({ state: "detached", timeout: SELECT_TIMEOUT_MS });
  return isListed;
}

/**
 * @param {import("@playwright/test").Page} page
 * @param {string} selector
 */
export const shows = (page, selector) =>
  page.waitForSelector(selector, { state: "visible", timeout: SELECT_TIMEOUT_MS }).then(
    () => true,
    () => false,
  );

/**
 * Whether what `selector` names lies inside the window, waiting up to `timeout` for it to.
 *
 * @param {import("@playwright/test").Page} page
 * @param {string} selector
 * @param {number} timeout
 */
export const isInWindow = (page, selector, timeout) =>
  page
    .waitForFunction(
      (target) => {
        const box = document.querySelector(target)?.getBoundingClientRect();
        return !!box && box.width > 0 && box.left >= 0 && box.top >= 0 && box.right <= window.innerWidth && box.bottom <= window.innerHeight;
      },
      selector,
      { timeout },
    )
    .then(
      () => true,
      () => false,
    );

/**
 * Shows everything with the fit tool, then zooms onto what `selector` names until it reads.
 *
 * @param {import("@playwright/test").Page} page
 * @param {string} selector
 */
async function fitThenZoomOnto(page, selector) {
  await page.locator("[data-dms-mockup-viewer-toolbar] [data-dms-canvas-fit]").click({ timeout: SELECT_TIMEOUT_MS });
  await zoomOnto(page, selector);
}

const CANVAS_VIEWPORT = "[data-dms-components-viewport]";
const CENTER_STEPS = 6;
const CENTER_TOLERANCE_PX = 8;

/**
 * Pans the canvas with the plain wheel until the middle of what `selector` names is the middle of the canvas's viewport,
 * which sits left of the inspector's rail: a zoom about the card keeps it where the fit left it, which can be under the
 * canvas's right edge, the minimap or the inspector.
 *
 * @param {import("@playwright/test").Page} page
 * @param {string} selector
 */
async function centerOnCanvas(page, selector) {
  for (let step = 0; step < CENTER_STEPS; step += 1) {
    const offset = await page.evaluate(
      ({ target, viewport }) => {
        const box = document.querySelector(target)?.getBoundingClientRect();
        const room = document.querySelector(viewport)?.getBoundingClientRect();
        if (!box || !room) return null;
        return { dx: box.left + box.width / 2 - (room.left + room.width / 2), dy: box.top + box.height / 2 - (room.top + room.height / 2), x: room.left + room.width / 2, y: room.top + room.height / 2 };
      },
      { target: selector, viewport: CANVAS_VIEWPORT },
    );
    if (!offset || (Math.abs(offset.dx) < CENTER_TOLERANCE_PX && Math.abs(offset.dy) < CENTER_TOLERANCE_PX)) return;
    await page.mouse.move(offset.x, offset.y);
    await page.mouse.wheel(offset.dx, offset.dy);
    await page.waitForTimeout(100);
  }
}

/**
 * Selects what `selector` names on the Design system canvas wherever the camera is. A click on the canvas leaves the
 * camera where it is, and the canvas opens on everything at once, too small to read, so the card that holds it is
 * first chosen in the mockup search by its name, which eases the camera onto it; for a card the search does not list as
 * a component, such as the project lane's, or a card the camera leaves off the window once it draws it in full, the fit
 * tool shows everything and the wheel zooms onto it until it reads. The click is then dispatched on the element, since a cell off screen takes no click at a point. Answers once it lies inside the
 * window.
 *
 * @param {import("@playwright/test").Page} page
 * @param {string} selector
 */
export async function selectOnCanvas(page, selector) {
  const card = await page.locator(selector).first().evaluate(
    (element) => {
      const found = element.closest("[data-dms-component-card]");
      return found ? { name: found.getAttribute("aria-label") ?? "" } : null;
    },
    undefined,
    { timeout: SELECT_TIMEOUT_MS },
  );
  if (card !== null) {
    const isListed = await pickInSearch(page, card.name);
    if (!isListed || !(await isInWindow(page, selector, SETTLE_MS))) await fitThenZoomOnto(page, selector);
  }
  if (card !== null) await centerOnCanvas(page, selector);
  await page.locator(selector).first().dispatchEvent("click", undefined, { timeout: SELECT_TIMEOUT_MS });
  if (!(await isInWindow(page, selector, SELECT_TIMEOUT_MS))) throw new Error(`${selector} did not come inside the window`);
}
