/** The address of the preview frame the mockup viewer draws each page in. */
export const PREVIEW_PATH = "/dms-preview";
const DRAW_TIMEOUT_MS = 30_000;
const POLL_MS = 500;
/** How long a drawn frame is left to settle before it is read. */
export const SETTLE_MS = 3_000;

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
