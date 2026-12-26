import type { Page } from "@playwright/test";
import { expect, test } from "@antelopejs/dms/e2e";

const SHORTCUTS_PAGE = "/settings/user/shortcuts";
const PLATFORM_COOKIE = "dms-keyboard-platform";
const HEIGHT = 940;
const NARROWEST = 1100;
/** Less than what "Windows & Linux" is wider than "macOS", so one width at least fits only the shorter text beside the search field. */
const STEP = 20;
const WIDTHS = Array.from(
  { length: 31 },
  (_, index) => NARROWEST + index * STEP,
);

/** How far below the search field the first group of shortcuts starts, at each of `WIDTHS`. */
async function firstGroupOffsets(page: Page): Promise<Record<number, number>> {
  const search = page.getByRole("textbox", { name: /^Search shortcuts/ });
  const group = page.locator("section").filter({ hasText: "Global" }).first();
  await expect(group).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const offsets: Record<number, number> = {};
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: HEIGHT });
    const [from, to] = [await search.boundingBox(), await group.boundingBox()];
    if (!from || !to)
      throw new Error(
        `the page draws no search field or no group at ${width} px`,
      );
    offsets[width] = Math.round(to.y - from.y);
  }
  return offsets;
}

test("the shortcuts page keeps its groups in place when the browser detects another keyboard layout than the server printed (fails when the detected layout's line takes the room of its own text alone)", async ({
  adminPage,
  baseURL,
}) => {
  await adminPage
    .context()
    .addCookies([{ name: PLATFORM_COOKIE, value: "mac", url: baseURL }]);
  const devtools = await adminPage.context().newCDPSession(adminPage);
  await devtools.send("Emulation.setScriptExecutionDisabled", { value: true });
  await adminPage.goto(SHORTCUTS_PAGE);
  await expect(adminPage.getByText(/Detected macOS/)).toBeVisible();
  const printed = await firstGroupOffsets(adminPage);

  await devtools.send("Emulation.setScriptExecutionDisabled", { value: false });
  await adminPage.reload();
  await expect(adminPage.getByText(/Detected Windows & Linux/)).toBeVisible();
  expect(await firstGroupOffsets(adminPage)).toEqual(printed);
});
