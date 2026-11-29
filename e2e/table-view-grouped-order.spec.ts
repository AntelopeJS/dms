import { expect, test } from "@antelopejs/dms/e2e";

const VIEWS_PAGE = "/table-view/table-view-views";

test("a grouped table opens on the first status its badge declares, and its last page ends on the last one", async ({
  adminPage,
}) => {
  await adminPage.goto(VIEWS_PAGE);
  const table = adminPage.getByRole("table", { name: "Runs by status" });
  const card = adminPage.locator(".dms-card", { has: table });
  const rows = table.getByRole("row");

  await expect(rows.nth(1)).toHaveText(/^\s*Healthy\s*27\s*$/);

  await card.getByRole("button", { name: "Last page" }).click();
  await expect(rows.nth(1)).toHaveText(/^\s*Failing\s*1\s*$/);
  await expect(rows.nth(3)).toHaveText(/^\s*Paused\s*1\s*$/);
});
