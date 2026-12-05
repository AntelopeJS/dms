import { expect, test } from "@antelopejs/dms/e2e";

const VIEWS_PAGE = "/table-view/table-view-views";

test("a grouped table leads with the rows pinnedRows accepts, in a group of their own that folds", async ({
  adminPage,
}) => {
  await adminPage.goto(VIEWS_PAGE);
  const table = adminPage.getByRole("table", { name: "Runs by procedure" });
  const rows = table.getByRole("row");
  const pinnedHeader = rows.nth(1);
  const pinnedRun = table.getByRole("row", { name: /run_8f7a38/ });

  await expect(pinnedHeader).toHaveText(/^\s*Needs attention\s*1\s*$/i);
  await expect(rows.nth(2)).toContainText("Degraded");
  await expect(rows.nth(3)).toHaveText(/^\s*Abandoned cart reminder\s*4\s*$/);

  const fold = pinnedHeader.getByRole("button");
  await fold.click();
  await expect(pinnedRun).toBeHidden();
  await fold.click();
  await expect(pinnedRun).toBeVisible();
});
