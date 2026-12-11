import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Frame, Page } from "@playwright/test";
import { expect, test } from "@antelopejs/dms/e2e";

const MOCKUP = "section-title";
const VIEWPORT = { width: 1280, height: 900 };
const PREVIEW_PATH = "/dms-preview";
const FRAME_TIMEOUT_MS = 30_000;
/** The profile write that stores the picked language; a navigation before it lands reverts the interface. */
const PROFILE_PATH = "/settings/user/profile";
const POLL_MS = 250;
/** A key the dashboard's own locale files translate, as a built page's category title is. */
const SECTION_KEY = "$menu.section.settings";
const SECTION_TITLE = "[data-dms-preview-section-title]";

const LABELS = [
  { locale: "en-GB", language: "English", label: "Settings" },
  { locale: "fr-FR", language: "Français", label: "Paramètres" },
];

async function drawnPreview(page: Page): Promise<Frame> {
  const deadline = Date.now() + FRAME_TIMEOUT_MS;
  for (;;) {
    const frame = page
      .frames()
      .find((candidate) => candidate.url().includes(PREVIEW_PATH));
    const drawn = await frame
      ?.locator(SECTION_TITLE)
      .first()
      .isVisible()
      .catch(() => false);
    if (frame && drawn) return frame;
    if (Date.now() > deadline)
      throw new Error("the preview frame never drew a section title");
    await page.waitForTimeout(POLL_MS);
  }
}

test.use({ dmsOptions: { backend: "dev" } });

for (const { locale, language, label } of LABELS) {
  test.describe(locale, () => {
    test(`the section of a built page reads its translated label in ${locale}, never its $ key (fails when the frame draws a category title untranslated)`, async ({
      adminPage,
      dms,
    }) => {
      await adminPage.setViewportSize(VIEWPORT);
      await adminPage.goto("/page-access/access-empty-layout");
      await adminPage.getByRole("combobox", { name: "Language" }).click();
      const stored = adminPage.waitForResponse(
        (response) =>
          response.url().includes(PROFILE_PATH) &&
          response.request().method() === "POST",
      );
      await adminPage.getByRole("option", { name: language }).click();
      await stored;
      await expect(
        adminPage.getByRole("combobox", { name: /Langue|Language/ }),
      ).toContainText(language);
      const folder = join(
        dms.state.runPlayground ?? dms.state.playground,
        "mockups",
        `${MOCKUP}-${locale.slice(0, 2)}`,
      );
      mkdirSync(folder, { recursive: true });
      writeFileSync(
        join(folder, "spec.json"),
        JSON.stringify({
          version: 1,
          title: "Section title",
          categories: [{ id: "root", title: SECTION_KEY }],
          pages: [
            {
              id: "home",
              title: "Home",
              category: "root",
              tree: [
                {
                  type: "KpiCard",
                  options: { title: "Revenue", staticValue: 9 },
                },
              ],
            },
          ],
        }),
      );
      await adminPage.goto(
        `/mockup?name=${MOCKUP}-${locale.slice(0, 2)}&page=home`,
      );
      const frame = await drawnPreview(adminPage);
      await expect(async () => {
        const titles = (
          await frame.locator(SECTION_TITLE).allTextContents()
        ).map((title) => title.trim());
        expect(titles).toContain(label);
        expect(titles.some((title) => title.includes("$"))).toBe(false);
      }).toPass({ timeout: FRAME_TIMEOUT_MS });
    });
  });
}
