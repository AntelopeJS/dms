const SELECT_TIMEOUT_MS = 30_000;

/**
 * Selects what `selector` names on the Components canvas wherever the camera is, as the keyboard or the outline
 * would: the click is dispatched on the element, since a cell off screen takes no click at a point, and the camera
 * then eases onto the selection. Answers once it lies inside the window.
 *
 * @param {import("@playwright/test").Page} page
 * @param {string} selector
 */
export async function selectOnCanvas(page, selector) {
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
