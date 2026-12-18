import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "@antelopejs/dms/e2e";
import { KORA_PAGE, writeKoraMockup } from "./reference/helpers/kora-mockup.js";

const SYSTEM = "roundest";
const MOCKUP = "kora-roundest";
const FRAME = "[data-dms-mockup-canvas] iframe";
const CARDS = '.dms-atom--card, [data-dms-atom~="card"]';
const MODE_TIMEOUT_MS = 60_000;

/** The DMS default's corner radius as the slider reads it, in px. */
const MEDIUM_PX = 5.3;
/** The radius slider's end, in px, which End moves it to. */
const SLIDER_END_PX = 32;

async function openMode(page: Page, label: string): Promise<void> {
  await page
    .locator('[data-dms-mockup-mode-switch] [role="radio"]', { hasText: label })
    .click();
}

test.use({ dmsOptions: { backend: "dev" } });

test("End on the corner radius slider writes the slider's end, kept after a reload, and no card of the Kora page has text its rounded corner cuts (fails when the key commits the radius from before it, or the card radius it gives cuts into a card's heading)", async ({
  adminPage: page,
  dms,
}) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const playground = dms.state.runPlayground ?? dms.state.playground;
  const folder = join(playground, "design-systems", SYSTEM);
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "theme.json"), JSON.stringify({}));
  writeKoraMockup(playground, MOCKUP, SYSTEM, "light");
  const studio = `/studio/${MOCKUP}?page=${KORA_PAGE}&width=desktop&data=sample`;

  await page.goto(studio);
  await openMode(page, "Design system");
  const thumb = page.locator(
    '[data-dms-design-slider="radius"] [role="slider"]',
  );
  const readout = page.locator('[data-dms-design-readout="radius"]');
  await expect(readout).toContainText(`${MEDIUM_PX} px`, {
    timeout: MODE_TIMEOUT_MS,
  });
  await thumb.focus();
  await thumb.press("End");
  await expect(readout).toContainText(`${SLIDER_END_PX} px`);
  await expect(
    page.locator("[data-dms-design-inspector] [data-dms-design-status]"),
  ).toContainText("Written", { timeout: MODE_TIMEOUT_MS });

  await page.goto(studio);
  const cards = page.frameLocator(FRAME).locator(CARDS);
  await expect(cards.first()).toBeVisible({ timeout: MODE_TIMEOUT_MS });
  await expect
    .poll(() =>
      cards
        .first()
        .evaluate((card) => getComputedStyle(card).borderTopLeftRadius),
    )
    .toBe(`${SLIDER_END_PX}px`);

  const cut = await cards.evaluateAll((elements) =>
    elements.flatMap((card) => {
      const box = card.getBoundingClientRect();
      const radius = Math.min(
        Number.parseFloat(getComputedStyle(card).borderTopLeftRadius),
        box.width / 2,
        box.height / 2,
      );
      const centre = (at: number, start: number, end: number) =>
        at < start + radius
          ? start + radius
          : at > end - radius
            ? end - radius
            : undefined;
      const texts = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
      const found: string[] = [];
      for (let node = texts.nextNode(); node; node = texts.nextNode()) {
        const text = node.textContent?.trim();
        if (!text) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const line of range.getClientRects()) {
          const left = Math.max(line.left, box.left);
          const right = Math.min(line.right, box.right);
          const top = Math.max(line.top, box.top);
          const bottom = Math.min(line.bottom, box.bottom);
          if (left >= right || top >= bottom) continue;
          const corners = [
            [left, top],
            [right, top],
            [left, bottom],
            [right, bottom],
          ] as const;
          const isCut = corners.some(([x, y]) => {
            const cx = centre(x, box.left, box.right);
            const cy = centre(y, box.top, box.bottom);
            return (
              cx !== undefined &&
              cy !== undefined &&
              Math.hypot(x - cx, y - cy) > radius + 0.5
            );
          });
          if (isCut) found.push(text);
        }
      }
      return found;
    }),
  );
  expect(cut).toEqual([]);

  await openMode(page, "Design system");
  await expect(readout).toContainText(`${SLIDER_END_PX} px`, {
    timeout: MODE_TIMEOUT_MS,
  });
});
