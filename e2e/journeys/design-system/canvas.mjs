const SELECT_TIMEOUT_MS = 30_000;
const LISTED_TIMEOUT_MS = 2_000;

/**
 * Selects what `selector` names on the Design system canvas wherever the camera is. A click on the canvas leaves the
 * camera where it is, and the canvas opens on everything at once, too small to read, so the card that holds it is
 * first chosen in the quick jump by its name, which eases the camera onto it; a card the quick jump does not list, such
 * as the project lane's, is left where the camera shows it. The click is then dispatched on the element, since a cell
 * off screen takes no click at a point. Answers once it lies inside the window.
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
    else await page.keyboard.press("Escape");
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
