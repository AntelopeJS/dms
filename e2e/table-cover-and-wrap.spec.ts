import type { Locator, Page } from "@playwright/test";
import { expect, test } from "@antelopejs/dms/e2e";

const VIEWS_PAGE = "/table-view/table-view-views";
/** Its rows open a side panel on a click, which marks the row open and leaves the table usable. */
const SIDE_PANEL_PAGE = "/table-view/table-view-request-log";
const NO_MATCH_PAGE =
  "/table-view/table-view-query-filters?email=nobody@example.com";
const PHONE = { width: 390, height: 844 };

/** What a translucent design system sets: a card that shows what is under it, over an opaque cover, and a blur. */
async function drawTranslucent(page: Page): Promise<void> {
  await page.evaluate(() => {
    const root = document.documentElement.style;
    root.setProperty(
      "--dms-surface-card",
      "color-mix(in srgb, var(--ui-bg) 50%, transparent)",
    );
    root.setProperty("--dms-surface-cover", "var(--ui-bg)");
    root.setProperty("--dms-surface-backdrop", "blur(12px)");
  });
}

/** Checks every pinned cell of a row, and gives the background they are painted with. */
async function opaquePinnedBackground(row: Locator): Promise<string> {
  const cells = await pinnedCells(row);
  expect(cells.length).toBeGreaterThan(0);
  for (const cell of cells) {
    expect(cell.alpha, cell.background).toBe(255);
    expect(cell.backdropFilter).toBe("none");
  }
  return cells[0].background;
}

/** How each pinned cell of a row is painted: the alpha of its background out of 255, and its backdrop filter. */
function pinnedCells(row: Locator) {
  return row
    .locator('td:is([data-pinned="left"], [data-pinned="right"])')
    .evaluateAll((cells) =>
      cells.map((cell) => {
        const { backgroundColor, backdropFilter } = getComputedStyle(cell);
        const context = document.createElement("canvas").getContext("2d");
        if (!context) throw new Error("no canvas context");
        context.fillStyle = backgroundColor;
        context.fillRect(0, 0, 1, 1);
        return {
          background: backgroundColor,
          alpha: context.getImageData(0, 0, 1, 1).data[3],
          backdropFilter,
        };
      }),
    );
}

test("the pinned cells of a selected row stay opaque and unfiltered over a translucent card (fails when a cell covers or tints with the card surface, or filters its backdrop)", async ({
  adminPage,
}) => {
  await adminPage.goto(VIEWS_PAGE);
  const row = adminPage
    .getByRole("table", { name: "Job runs" })
    .getByRole("row")
    .filter({ has: adminPage.getByRole("checkbox") })
    .nth(1);
  await expect(row).toBeVisible();
  await drawTranslucent(adminPage);
  const plain = await opaquePinnedBackground(row);

  await row.getByRole("checkbox").click();
  await expect(row).toHaveAttribute("data-selected", "true");
  await expect.poll(() => opaquePinnedBackground(row)).not.toBe(plain);
});

test("the pinned cells of an open row stay opaque and unfiltered over a translucent card (fails when the open tint mixes over the card surface)", async ({
  adminPage,
}) => {
  await adminPage.goto(SIDE_PANEL_PAGE);
  const row = adminPage
    .getByRole("table", { name: "Requests" })
    .getByRole("row")
    .nth(1);
  await expect(row).toBeVisible();
  await drawTranslucent(adminPage);
  const plain = await opaquePinnedBackground(row);

  await row.getByRole("cell").nth(1).click();
  await expect(row).toHaveAttribute("data-open", "true");
  await expect.poll(() => opaquePinnedBackground(row)).not.toBe(plain);
});

test("the empty state of a table wider than the screen wraps its description inside the table's viewport (fails when the empty body keeps the table's nowrap)", async ({
  adminPage,
}) => {
  await adminPage.setViewportSize(PHONE);
  await adminPage.goto(NO_MATCH_PAGE);
  const table = adminPage.getByRole("table");
  const description = table.getByText("The page URL may filter the rows too");
  await expect(description).toBeVisible();

  const drawn = await description.evaluate((paragraph) => {
    let scroller = paragraph.parentElement;
    while (scroller && getComputedStyle(scroller).overflowX !== "auto")
      scroller = scroller.parentElement;
    if (!scroller) throw new Error("the table has no scroller");
    const text = document.createRange();
    text.selectNodeContents(paragraph);
    const lines = [...text.getClientRects()];
    return {
      tableOverflows: scroller.scrollWidth > scroller.clientWidth,
      lines: new Set(lines.map((line) => Math.round(line.top))).size,
      textRight: Math.max(...lines.map((line) => line.right)),
      viewportRight: scroller.getBoundingClientRect().right,
    };
  });

  expect(drawn.tableOverflows).toBe(true);
  expect(drawn.lines).toBeGreaterThan(1);
  expect(drawn.textRight).toBeLessThanOrEqual(drawn.viewportRight);
});
