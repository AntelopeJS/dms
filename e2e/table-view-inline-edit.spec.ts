import { expect, test } from "@antelopejs/dms/e2e";

const INLINE_EDIT_PAGE = "/table-view/table-view-inline-edit";

test("a user edits a price in the grid with the keyboard, and the new price survives a reload", async ({
  adminPage,
}) => {
  await adminPage.goto(INLINE_EDIT_PAGE);
  const price = adminPage.getByRole("button", {
    name: "Edit Price of Acoustic wall panel",
  });
  await expect(price).toBeVisible();
  const typed = (await price.innerText()).includes("777") ? "778" : "777";

  await price.focus();
  await adminPage.keyboard.press("Enter");
  await expect(adminPage.locator("input:focus")).toBeVisible();
  await adminPage.keyboard.type(typed);
  await adminPage.keyboard.press("Enter");
  await expect(price).toContainText(typed);

  await adminPage.reload();
  await expect(price).toContainText(typed);
});
