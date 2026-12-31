import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Page } from "@playwright/test";
import { expect, test } from "@antelopejs/dms/e2e";

const MOCKUP = "customer-file";
const ADDRESS = "studio@example.com";
const ON_BLOCK = {
  text: "Show the margin beside the revenue",
  place: { x: 0.5, y: 0.17 },
};
const ON_EMPTY_SPACE = {
  text: "Add last year here",
  place: { x: 0.6, y: 0.47 },
};
const EXPORT_TIMEOUT_MS = 120_000;
const PAGE_WIDTH = 1280;

const SPEC = {
  version: 1,
  title: "Customer file",
  pages: [
    {
      id: "summary",
      title: "Summary",
      headerActions: [
        {
          label: "See the figures",
          target: { type: "page", url: "page:figures" },
        },
      ],
      tree: [
        { type: "KpiCard", options: { title: "Revenue", staticValue: 12 } },
      ],
    },
    {
      id: "figures",
      title: "Figures",
      tree: [{ type: "KpiCard", options: { title: "Costs", staticValue: 7 } }],
    },
  ],
};

test.use({ dmsOptions: { backend: "dev" } });

async function pickFromMenu(studio: Page, entry: string): Promise<void> {
  await studio.locator("[data-dms-mockup-more]").click();
  await studio.locator(entry).click();
}

async function spotOf(
  page: Page,
  selector: string,
  sheet: string,
  index: number,
) {
  const pin = await page.locator(selector).nth(index).boundingBox();
  const drawn = await page.locator(sheet).first().boundingBox();
  if (!pin || !drawn) throw new Error(`${selector} is not on screen`);
  const scale = PAGE_WIDTH / drawn.width;
  return {
    x: Math.round((pin.x - drawn.x) * scale),
    y: Math.round((pin.y + pin.height - drawn.y) * scale),
  };
}

test("a customer opens the exported file from the disk with no network, comments a page twice and mails it, and the comments come back as pins at the same spots, on a block or on empty space (fails when the file asks for anything, its policy blocks its own viewer, or a pin moves)", async ({
  adminPage: studio,
  dms,
  browser,
}, testInfo) => {
  test.setTimeout(EXPORT_TIMEOUT_MS * 2);
  const folder = join(
    dms.state.runPlayground ?? dms.state.playground,
    "mockups",
    MOCKUP,
  );
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "spec.json"), JSON.stringify(SPEC));

  await studio.goto(`/studio/${MOCKUP}`);
  await expect(studio.locator("[data-dms-mockup-overview-frame]")).toHaveCount(
    SPEC.pages.length,
  );
  await pickFromMenu(studio, "[data-dms-mockup-customer-export]");
  await studio
    .locator("[data-dms-mockup-customer-export-address]")
    .fill(ADDRESS);
  const downloading = studio.waitForEvent("download", {
    timeout: EXPORT_TIMEOUT_MS,
  });
  await studio.locator("[data-dms-mockup-customer-export-run]").click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe("Customer-file.html");
  const path = testInfo.outputPath("customer.html");
  await download.saveAs(path);

  const customer = await browser.newContext({ offline: true });
  const file = await customer.newPage();
  const asked: string[] = [];
  const refused: string[] = [];
  file.on("request", (request) => asked.push(request.url()));
  file.on("console", (message) => refused.push(message.text()));
  file.on("pageerror", (error) => refused.push(error.message));
  const address = pathToFileURL(path).href;
  await file.goto(address);
  await expect(file.locator('[data-arrow="summary>figures"]')).toBeAttached();
  await file.getByRole("button", { name: "Open Summary" }).click();
  const picture = file.locator("[data-sheet] img");
  await expect(picture).toBeVisible();
  expect(
    await picture.evaluate((image) =>
      image instanceof HTMLImageElement ? image.naturalWidth : 0,
    ),
  ).toBe(PAGE_WIDTH * 2);

  const comments = [ON_BLOCK, ON_EMPTY_SPACE];
  for (const { text, place } of comments) {
    const sheet = await file.locator("[data-sheet]").boundingBox();
    if (!sheet) throw new Error("the page is not on screen");
    await file.mouse.click(
      sheet.x + sheet.width * place.x,
      sheet.y + sheet.width * place.y,
    );
    await file.keyboard.type(text);
  }
  const pinned = await Promise.all(
    comments.map((_, index) =>
      spotOf(file, "[data-sheet] [data-comment]", "[data-sheet]", index),
    ),
  );
  await file.reload();
  await file.getByRole("button", { name: "2 comments" }).click();
  await expect(file.locator("textarea")).toHaveCount(comments.length);
  expect(asked.filter((url) => !url.startsWith("data:"))).toEqual([
    address,
    address,
  ]);

  await file.getByRole("button", { name: "Send by email" }).click();
  const mail = await file.locator("dialog textarea").inputValue();
  for (const { text } of comments) expect(mail).toContain(text);
  expect(refused).toEqual([]);
  await customer.close();

  await pickFromMenu(studio, "[data-dms-mockup-customer-import]");
  await studio.locator("[data-dms-mockup-customer-import-text]").fill(mail);
  await studio.locator("[data-dms-mockup-customer-import-run]").click();
  await expect(
    studio.locator("[data-dms-mockup-customer-import-report]"),
  ).toContainText("2 comments added");

  await studio.goto(`/studio/${MOCKUP}?page=summary&width=desktop`);
  const pins = studio.locator("[data-dms-mockup-pin]");
  await expect(pins).toHaveCount(comments.length);
  for (const [index, spot] of pinned.entries()) {
    await expect
      .poll(async () => {
        const now = await spotOf(
          studio,
          "[data-dms-mockup-pin]",
          "[data-dms-mockup-canvas] iframe",
          index,
        );
        return Math.hypot(now.x - spot.x, now.y - spot.y);
      })
      .toBeLessThan(4);
  }
  await pins.first().click();
  const card = studio.locator("[data-dms-mockup-pin-card]");
  await expect(card.locator("[data-dms-mockup-pin-customer-text]")).toHaveText(
    ON_BLOCK.text,
  );
  await expect(card.locator("textarea")).toHaveCount(0);
  await expect(card.locator("[data-dms-mockup-pin-status]")).toHaveCount(0);
});
