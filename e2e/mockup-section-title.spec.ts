import { expect, test } from "@antelopejs/dms/e2e";
import { frameWith } from "./journeys/mockups/preview.mjs";
import { writeSpec } from "./journeys/mockups/spec.mjs";

const MOCKUP = "section-title";
const VIEWPORT = { width: 1280, height: 900 };
const FRAME_TIMEOUT_MS = 30_000;
/** The write that stores the picked language, in the account and in the session the next page is drawn from. */
const LANGUAGE_PATH = "/api/_auth/language";
/** A key the dashboard's own locale files translate, as a built page's category title is. */
const SECTION_KEY = "$menu.section.settings";
const SECTION_TITLE = "[data-dms-preview-section-title]";

const LABELS = [
  { locale: "en-GB", language: "English", label: "Settings" },
  { locale: "fr-FR", language: "Français", label: "Paramètres" },
];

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
          response.url().includes(LANGUAGE_PATH) &&
          response.request().method() === "POST",
      );
      await adminPage.getByRole("option", { name: language }).click();
      await stored;
      await expect(
        adminPage.getByRole("combobox", { name: /Langue|Language/ }),
      ).toContainText(language);
      writeSpec(dms, `${MOCKUP}-${locale.slice(0, 2)}`, {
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
      });
      await adminPage.goto(`/studio/${MOCKUP}-${locale.slice(0, 2)}?page=home`);
      const frame = await frameWith(adminPage, SECTION_TITLE);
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
