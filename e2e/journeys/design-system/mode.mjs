export const MODE_TIMEOUT_MS = 30_000;

/**
 * Opens the editor's Design system mode, its board shown.
 *
 * @param {import("@playwright/test").Page} page
 */
export async function openDesignMode(page) {
  await page.locator('[data-dms-mockup-mode-switch] [role="radio"]', { hasText: "Design system" }).click();
  await page.waitForSelector("[data-dms-design-board]", { timeout: MODE_TIMEOUT_MS });
}

/**
 * Waits until the inspector's status line starts with `prefix`.
 *
 * @param {import("@playwright/test").Page} page
 * @param {string} prefix
 */
export const status = (page, prefix) =>
  page
    .waitForFunction((start) => document.querySelector("[data-dms-design-status]")?.textContent?.trim().startsWith(start), prefix, { timeout: MODE_TIMEOUT_MS })
    .then(
      () => true,
      () => false,
    );
