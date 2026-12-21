import { expect, test } from "@antelopejs/dms/e2e";
import { KORA_PAGE, writeKoraMockup } from "./reference/helpers/kora-mockup.js";

const MOCKUP = "kora-design-first";
const FRAME = "[data-dms-mockup-canvas] iframe";
const BLOCK = "[data-dms-preview-block]";
/** How long the design read is held while the page draws no block: longer than the page takes to draw one once its frame is ready. */
const HOLD_MS = 8_000;

test.use({ dmsOptions: { backend: "dev" } });

test("draws a mockup page in its design system from its first block when the design reads after the frame is ready (fails when the page draws first in the platform's design)", async ({
  adminPage: page,
  dms,
}) => {
  await page.addInitScript((block) => {
    if (window === window.top) return;
    new MutationObserver((_, observer) => {
      if (!document.querySelector(block)) return;
      const html = document.documentElement;
      html.dataset.firstBlockDesign = String(
        html.hasAttribute("data-dms-design-surface"),
      );
      observer.disconnect();
    }).observe(document, { childList: true, subtree: true });
  }, BLOCK);
  const preview = page.frameLocator(FRAME);
  await page.route(/\/api\/mockup-design\?mockup=/, async (route) => {
    await preview
      .locator(BLOCK)
      .first()
      .waitFor({ timeout: HOLD_MS })
      .catch(() => undefined);
    await route.continue();
  });
  writeKoraMockup(
    dms.state.runPlayground ?? dms.state.playground,
    MOCKUP,
    "brutalist",
    "light",
  );

  await page.goto(`/studio/${MOCKUP}?page=${KORA_PAGE}&width=desktop`);

  await expect(preview.locator(BLOCK).first()).toBeVisible({
    timeout: 60_000,
  });
  await expect(preview.locator("html")).toHaveAttribute(
    "data-first-block-design",
    "true",
  );
});
