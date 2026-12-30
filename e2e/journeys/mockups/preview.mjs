/** The address of the preview frame the mockup viewer draws each page in. */
export const PREVIEW_PATH = "/dms-preview";
const DRAW_TIMEOUT_MS = 30_000;
const FRAME_POLL_MS = 250;
const POLL_MS = 500;
/** How long a drawn frame is left to settle before it is read. */
export const SETTLE_MS = 3_000;

/**
 * @param {import("playwright-core").Page} page The viewer
 * @returns {import("playwright-core").Frame | undefined} The viewer's page frame, once it is on the page
 */
export function previewFrame(page) {
  return page
    .frames()
    .find(
      (candidate) =>
        candidate.url().includes(PREVIEW_PATH) &&
        new URL(candidate.url()).searchParams.get("frame") === "page",
    );
}

/**
 * Waits until the preview frame takes clicks and holds an element matching `selector`. Until the viewer has the page
 * drawn, a click on the frame falls through to the canvas, though the frame already holds the page's blocks.
 *
 * @param {import("playwright-core").Page} page The viewer
 * @param {string} selector
 * @param {number} [timeoutMs]
 * @returns {Promise<import("playwright-core").Frame>} The frame
 */
export async function frameWith(page, selector, timeoutMs = DRAW_TIMEOUT_MS) {
  await page.locator('[data-dms-mockup-activation="drawn"]').waitFor({ timeout: timeoutMs });
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const frame = previewFrame(page);
    const found = frame
      ? await frame.locator(selector).first().isVisible().catch(() => false)
      : false;
    if (frame && found) return frame;
    if (Date.now() > deadline) throw new Error(`the preview frame never drew ${selector}`);
    await page.waitForTimeout(FRAME_POLL_MS);
  }
}

/**
 * The data state each block of the preview frame reports, once none is loading.
 *
 * @param {import("playwright-core").Page} page
 * @param {number} blocks How many blocks the frame draws
 */
export async function previewStates(page, blocks) {
  const deadline = Date.now() + DRAW_TIMEOUT_MS;
  /** @type {string[]} */
  let states = [];
  while (Date.now() < deadline) {
    const frame = page.frames().find((candidate) => candidate.url().includes(PREVIEW_PATH));
    states = frame
      ? await frame
          .evaluate(() => [...document.querySelectorAll("[data-dms-block-state]")].map((element) => element.getAttribute("data-dms-block-state") ?? ""))
          .catch(() => [])
      : [];
    if (states.length >= blocks && !states.includes("loading")) break;
    await page.waitForTimeout(POLL_MS);
  }
  await page.waitForTimeout(SETTLE_MS);
  return states;
}
