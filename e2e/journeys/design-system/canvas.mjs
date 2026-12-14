const SELECT_TIMEOUT_MS = 30_000;

/**
 * Selects what `selector` names on the Components canvas wherever the camera is. A click on the canvas leaves the
 * camera where it is, so the card that holds it is first selected through its outline row, which eases the camera
 * onto it; the click is then dispatched on the element, since a cell off screen takes no click at a point. Answers
 * once it lies inside the window.
 *
 * @param {import("@playwright/test").Page} page
 * @param {string} selector
 */
export async function selectOnCanvas(page, selector) {
  const card = await page.locator(selector).evaluate((element) => element.closest("[data-dms-component-card]")?.getAttribute("data-dms-component-card") ?? null, undefined, { timeout: SELECT_TIMEOUT_MS });
  const row = page.locator(`[data-dms-outline-item="${card}"]`);
  if (card !== null && (await row.count()) > 0) await row.first().dispatchEvent("click");
  await page.locator(selector).dispatchEvent("click", undefined, { timeout: SELECT_TIMEOUT_MS });
  await page.waitForFunction(
    (target) => {
      const box = document.querySelector(target)?.getBoundingClientRect();
      return !!box && box.width > 0 && box.left >= 0 && box.top >= 0 && box.right <= window.innerWidth && box.bottom <= window.innerHeight;
    },
    selector,
    { timeout: SELECT_TIMEOUT_MS },
  );
}
