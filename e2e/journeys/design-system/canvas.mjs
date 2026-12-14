const SELECT_TIMEOUT_MS = 30_000;
const LISTED_TIMEOUT_MS = 2_000;
/** The zoom a card is read at past its name tile. */
const READABLE_ZOOM = 0.6;
const ZOOM_STEPS = 80;

/** @param {import("@playwright/test").Page} page */
const zoomOf = (page) =>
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
 * Selects what `selector` names on the Design system canvas wherever the camera is. A click on the canvas leaves the
 * camera where it is, and the canvas opens on everything at once, too small to read, so the card that holds it is
 * first chosen in the quick jump by its name, which eases the camera onto it; for a card the quick jump does not list,
 * such as the project lane's, the fit tool shows everything and the wheel zooms onto it until it reads. The click is
 * then dispatched on the element, since a cell off screen takes no click at a point. Answers once it lies inside the
 * window.
 *
 * @param {import("@playwright/test").Page} page
 * @param {string} selector
 */
export async function selectOnCanvas(page, selector) {
  const card = await page.locator(selector).first().evaluate(
    (element) => {
      const found = element.closest("[data-dms-component-card]");
      return found ? { id: found.getAttribute("data-dms-component-card") ?? "", name: found.getAttribute("aria-label") ?? "" } : null;
    },
    undefined,
    { timeout: SELECT_TIMEOUT_MS },
  );
  if (card !== null) {
    await page.keyboard.press("ControlOrMeta+k");
    await page.locator("[data-dms-quick-jump-input]").fill(card.name, { timeout: SELECT_TIMEOUT_MS });
    const item = page.locator(`[data-dms-quick-jump-item="${card.id}"]`);
    const isListed = await item.waitFor({ timeout: LISTED_TIMEOUT_MS }).then(
      () => true,
      () => false,
    );
    if (isListed) await item.click({ timeout: SELECT_TIMEOUT_MS });
    else {
      await page.keyboard.press("Escape");
      await page.locator("[data-dms-mockup-viewer-toolbar] [data-dms-canvas-fit]").click({ timeout: SELECT_TIMEOUT_MS });
      await zoomOnto(page, selector);
    }
  }
  await page.locator(selector).first().dispatchEvent("click", undefined, { timeout: SELECT_TIMEOUT_MS });
  await page.waitForFunction(
    (target) => {
      const box = document.querySelector(target)?.getBoundingClientRect();
      return !!box && box.width > 0 && box.left >= 0 && box.top >= 0 && box.right <= window.innerWidth && box.bottom <= window.innerHeight;
    },
    selector,
    { timeout: SELECT_TIMEOUT_MS },
  );
}
