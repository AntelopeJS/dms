import type { Page } from "@playwright/test";
import { expect, test } from "@antelopejs/dms/e2e";

const TOOLBAR_PAGE =
  "/blocks/blocks-page-toolbar?toolbar-live.period=last-24h&toolbar-live.compare=none";
/** The last request of a language change: the server renders the old language until it answers. */
const USER_READ_PATH = "/api/_auth/user";
const WIDE = { width: 1600, height: 900 };
const MINUTES_READ_AGO = 59;
const MS_PER_MINUTE = 60_000;
const DEFAULT_LANGUAGE = "English";

const LANGUAGES = [
  {
    language: DEFAULT_LANGUAGE,
    seconds: /^Updated \d s ago$/,
    minutes: /^Updated 59 min ago$/,
  },
  {
    language: "Français",
    seconds: /^Mis à jour il y a \d s$/,
    minutes: /^Mis à jour il y a 59 min$/,
  },
];

interface Row {
  height: number;
  spacer: number;
  chipRight: number;
  liveLeft: number;
  periodLeft: number;
}

/** Where the page's first toolbar draws its scope chip, its live toggle and its period. */
function drawnRow(page: Page): Promise<Row> {
  return page.evaluate(() => {
    const boxOf = (selector: string) => {
      const element = document.querySelector(selector);
      if (!element) throw new Error(`the page draws no ${selector}`);
      return element.getBoundingClientRect();
    };
    return {
      height: boxOf(".dms-page-toolbar").height,
      spacer: boxOf(".dms-page-toolbar__spacer").width,
      chipRight: boxOf(".dms-page-toolbar > :first-child").right,
      liveLeft: boxOf('.dms-live-toggle [role="group"]').left,
      periodLeft: boxOf(".dms-period-selector").left,
    };
  });
}

/** The updated label's visible text, and how much wider than it the box the row keeps for it is. */
async function drawnLabel(page: Page, text: RegExp) {
  const label = page
    .locator(".dms-page-toolbar")
    .first()
    .getByText(text)
    .filter({ visible: true });
  await expect(label).toBeVisible();
  return label.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const room = element.parentElement?.getBoundingClientRect().width ?? 0;
    return { left: box.left, slack: room - box.width };
  });
}

async function pickLanguage(page: Page, language: string): Promise<void> {
  await page.goto("/settings/user/region");
  const picker = page.getByRole("combobox", { name: "Application language" });
  await expect(picker).toBeVisible();
  const reread = page.waitForResponse(
    (response) =>
      response.url().includes(USER_READ_PATH) &&
      response.request().method() === "POST",
  );
  await picker.click();
  await page.getByRole("option", { name: language }).click();
  await reread;
}

for (const { language, seconds, minutes } of LANGUAGES) {
  test(`in ${language}, a live page's toolbar holds on one line in the width its shortest updated label needs, and nothing in it moves as the label grows (fails when the row keeps room for a longer label, or wraps once the label is longer)`, async ({
    adminPage,
  }) => {
    await adminPage.setViewportSize(WIDE);
    if (language !== DEFAULT_LANGUAGE) await pickLanguage(adminPage, language);
    await adminPage.goto(TOOLBAR_PAGE);
    const { slack } = await drawnLabel(adminPage, seconds);
    const wide = await drawnRow(adminPage);

    await adminPage.setViewportSize({
      ...WIDE,
      width: Math.ceil(WIDE.width - wide.spacer - slack),
    });
    await adminPage.reload();
    await drawnLabel(adminPage, seconds);
    const young = await drawnRow(adminPage);
    expect(young.height).toBe(wide.height);

    await adminPage.clock.setFixedTime(
      Date.now() + MINUTES_READ_AGO * MS_PER_MINUTE,
    );
    const label = await drawnLabel(adminPage, minutes);
    const old = await drawnRow(adminPage);
    expect(old).toEqual(young);
    expect(label.left).toBeGreaterThanOrEqual(old.chipRight);
  });
}
