import type { Page } from "@playwright/test";
import { expect, test } from "@antelopejs/dms/e2e";
import {
  KORA_PAGE,
  parseDesigns,
  schemesOf,
  writeKoraMockup,
} from "./helpers/kora-mockup.js";

/** The window the viewer draws the 1280 px frame in at 100%, with room beside its panels. */
const WINDOW = { width: 2400, height: 1000 };
/** Room left below the frame once the window grows to show it whole. */
const BOTTOM_MARGIN_PX = 80;
/** The moment the page sees as now: nothing it draws reads the clock, but a frame that starts to must not move. */
const FROZEN_AT = new Date("2026-12-17T10:00:00Z");
/** The address the signed-in account shows in the sidebar, in place of the one the run made up. */
const ACCOUNT_EMAIL = "admin@atelier-lumen.test";

/** The frame the viewer draws the page in, its sidebar and header included. */
const FRAME = "[data-dms-mockup-canvas] iframe";
/** What a block carries while it draws, and what a chart carries until Apex has drawn it. */
const UNDRAWN =
  '[data-dms-block-state]:not([data-dms-block-state="ok"]), [aria-busy="true"]';

const DESIGNS = parseDesigns(process.env.DMS_REFERENCE_DESIGNS);

/** Waits until every block of the page has drawn its data, and the fonts are in. */
async function drawn(page: Page): Promise<void> {
  const preview = page.frameLocator(FRAME);
  await expect(preview.locator("[data-dms-preview-block]").first()).toBeVisible(
    { timeout: 60_000 },
  );
  await expect(preview.locator("[data-dms-block-state]").first()).toBeVisible();
  await expect(preview.locator(UNDRAWN)).toHaveCount(0);
  await expect(preview.locator("[data-dms-preview-issue]")).toHaveCount(0);
  await preview.locator("body").evaluate(() => document.fonts.ready);
}

test.use({ dmsOptions: { backend: "dev" } });

for (const design of DESIGNS) {
  for (const scheme of schemesOf(design)) {
    const name = `kora-${design}-${scheme}`;
    test(`kora ${design} ${scheme}`, async ({ adminPage: page, dms }) => {
      await page.setViewportSize(WINDOW);
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.clock.setFixedTime(FROZEN_AT);
      writeKoraMockup(
        dms.state.runPlayground ?? dms.state.playground,
        name,
        design,
        scheme,
      );

      await page.goto(
        `/studio/${name}?page=${KORA_PAGE}&width=desktop&data=sample`,
      );
      await drawn(page);
      expect(await page.evaluate(() => window.devicePixelRatio)).toBe(1);

      await page
        .frameLocator(FRAME)
        .getByText(/@verify\.local$/)
        .evaluate((element, email) => {
          element.textContent = email;
        }, ACCOUNT_EMAIL);

      const frame = page.locator(FRAME);
      const box = await frame.boundingBox();
      if (!box) throw new Error("the viewer drew no frame");
      await page.setViewportSize({
        width: WINDOW.width,
        height: Math.max(
          WINDOW.height,
          Math.ceil(box.y + box.height + BOTTOM_MARGIN_PX),
        ),
      });

      await expect(frame).toHaveScreenshot(`${name}.png`, {
        maxDiffPixels: 0,
        threshold: 0,
        animations: "disabled",
      });
    });
  }
}
